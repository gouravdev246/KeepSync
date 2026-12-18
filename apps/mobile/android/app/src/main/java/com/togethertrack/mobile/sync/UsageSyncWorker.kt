package com.togethertrack.mobile.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.togethertrack.mobile.location.LocationApiUploader
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore
import com.togethertrack.mobile.usagestats.UsageAccessChecker
import com.togethertrack.mobile.usagestats.UsageAccessPermissionStatus
import com.togethertrack.mobile.usagestats.UsageStatsCollector
import com.togethertrack.mobile.usagestats.UsageTimeUtils
import java.io.IOException

object UsageSyncRunner {

  private val runLock = Any()

  fun runSyncPass(context: Context): Int = synchronized(runLock) {
    val nowMs = System.currentTimeMillis()
    val nowIso = UsageTimeUtils.formatUtcIso(nowMs)
    val meta = UsageSyncVaultStore.loadMetadata(context)

    val consent = ConsentPreferencesStore.load(context)
    if (
      consent.disclosureAcceptedAt == null ||
        consent.sharingPaused ||
        (!consent.usageSharingEnabled && !consent.locationSharingEnabled)
    ) {
      return OUTCOME_NOOP_CONSENT
    }

    val credentials = UsageSyncVaultStore.loadCredentials(context) ?: return OUTCOME_UNCONFIGURED

    var lastSuccessAt = meta.lastSuccessfulSyncAt
    var lastError: String? = null
    var retryNeeded = false
    var unauthorizedStop = false

    if (consent.usageSharingEnabled) {
      val accessStatus = UsageAccessChecker.checkUsageAccess(context)
      if (accessStatus == UsageAccessPermissionStatus.GRANTED) {
        val dayWindow = UsageTimeUtils.currentLocalDayWindow(nowMs)
        val summary =
          UsageStatsCollector.collectUsageSummary(context, dayWindow.startTimeMs, dayWindow.endTimeMs)
        if (summary.status == "available" || summary.status == "empty" || summary.status == "partial") {
          UsageSyncVaultStore.enqueueDailySummary(
            context,
            PendingUsageRecord(
              deviceId = credentials.deviceId,
              localDate = dayWindow.localDateIso,
              timezone = dayWindow.timezoneId,
              totalForegroundMinutes = summary.totalForegroundMinutes,
              apps = summary.apps,
              collectedAtIso = summary.collectedAtIso,
            ),
          )
        }
      }

      var queue = UsageSyncVaultStore.loadQueue(context)
      val dueItems = queue.filter { it.nextAttemptAtMs <= nowMs }

      for (item in dueItems) {
        val currentCreds = UsageSyncVaultStore.loadCredentials(context) ?: break
        val outcome =
          try {
            UsageApiUploader.uploadWithRefresh(context, currentCreds, item)
          } catch (_: IOException) {
            UploadAttemptOutcome.RetryableFailure("Network unavailable while uploading usage summary.")
          }

        when (outcome) {
          is UploadAttemptOutcome.Success -> {
            queue = SyncQueueLogic.removeRecord(queue, item.deviceId, item.localDate)
            lastSuccessAt = outcome.uploadedAtIso
          }
          is UploadAttemptOutcome.RetryableFailure -> {
            queue =
              SyncQueueLogic.markRetryFailure(
                queue,
                item.deviceId,
                item.localDate,
                outcome.reason,
                nowMs,
              )
            lastError = outcome.reason
            retryNeeded = true
          }
          is UploadAttemptOutcome.UnauthorizedStop -> {
            queue = SyncQueueLogic.removeRecord(queue, item.deviceId, item.localDate)
            lastError = outcome.reason
            unauthorizedStop = true
            if (outcome.clearCredentials) {
              UsageSyncScheduler.cancelAllSyncWork(context)
              UsageSyncVaultStore.clearAllIncludingAccount(context)
            }
            break
          }
        }
      }

      UsageSyncVaultStore.saveQueue(context, queue)
    }

    if (!unauthorizedStop && consent.locationSharingEnabled) {
      val uploadedLocationCount = LocationApiUploader.flushQueue(context)
      if (uploadedLocationCount > 0) {
        lastSuccessAt = nowIso
      }
    }

    if (!unauthorizedStop) {
      val battery = BatteryStatusReader.readCurrentStatus(context)
      val currentCreds = UsageSyncVaultStore.loadCredentials(context)
      if (battery != null && currentCreds != null) {
        UsageApiUploader.uploadBatteryWithRefresh(context, currentCreds, battery)
      }
    }

    UsageSyncVaultStore.saveMetadata(
      context,
      meta.copy(
        lastSuccessfulSyncAt = lastSuccessAt,
        lastSyncAttemptAt = nowIso,
        lastSyncError = lastError,
      ),
    )

    return when {
      unauthorizedStop -> OUTCOME_UNAUTHORIZED
      retryNeeded -> OUTCOME_RETRY
      else -> OUTCOME_SUCCESS
    }
  }

  const val OUTCOME_SUCCESS = 0
  const val OUTCOME_RETRY = 1
  const val OUTCOME_UNAUTHORIZED = 2
  const val OUTCOME_NOOP_CONSENT = 3
  const val OUTCOME_UNCONFIGURED = 4
}

class UsageSyncWorker(
  appContext: Context,
  workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

  override suspend fun doWork(): Result {
    return when (UsageSyncRunner.runSyncPass(applicationContext)) {
      UsageSyncRunner.OUTCOME_RETRY -> Result.retry()
      UsageSyncRunner.OUTCOME_UNAUTHORIZED -> Result.failure()
      else -> Result.success()
    }
  }
}
