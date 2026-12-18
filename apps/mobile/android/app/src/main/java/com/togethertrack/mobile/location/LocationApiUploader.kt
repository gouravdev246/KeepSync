package com.togethertrack.mobile.location

import android.content.Context
import com.togethertrack.mobile.sync.BatteryStatusReader
import com.togethertrack.mobile.sync.RefreshOutcome
import com.togethertrack.mobile.sync.SyncSessionCredentials
import com.togethertrack.mobile.sync.UploadAttemptOutcome
import com.togethertrack.mobile.sync.UsageApiUploader
import com.togethertrack.mobile.sync.UsageSyncVaultStore
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore
import com.togethertrack.mobile.usagestats.UsageTimeUtils
import org.json.JSONObject
import java.io.IOException

object LocationApiUploader {

  fun flushQueue(context: Context): Int {
    val consent = ConsentPreferencesStore.load(context)
    if (consent.disclosureAcceptedAt == null || !consent.locationSharingEnabled || consent.sharingPaused) {
      LocationVaultStore.clearQueue(context)
      return 0
    }

    val credentials = UsageSyncVaultStore.loadCredentials(context) ?: return 0
    var queue = LocationVaultStore.loadQueue(context)
    var meta = LocationVaultStore.loadMetadata(context)
    var lastUploadedAt = meta.lastUploadedAt
    var lastError: String? = null
    var uploadedCount = 0

    for (point in queue) {
      val activeCreds = UsageSyncVaultStore.loadCredentials(context) ?: break
      val outcome =
        try {
          uploadWithRefresh(context, activeCreds, point)
        } catch (_: IOException) {
          UploadAttemptOutcome.RetryableFailure("Network unavailable while uploading location.")
        }

      when (outcome) {
        is UploadAttemptOutcome.Success -> {
          queue = queue.filterNot { it.recordedAtIso == point.recordedAtIso }
          lastUploadedAt = outcome.uploadedAtIso
          uploadedCount += 1
        }
        is UploadAttemptOutcome.RetryableFailure -> {
          lastError = outcome.reason
          break
        }
        is UploadAttemptOutcome.UnauthorizedStop -> {
          queue = queue.filterNot { it.recordedAtIso == point.recordedAtIso }
          lastError = outcome.reason
          if (outcome.clearCredentials) {
            UsageSyncVaultStore.clearAllIncludingAccount(context)
            LocationVaultStore.clearQueue(context)
          }
          break
        }
      }
    }

    LocationVaultStore.saveQueue(context, queue)
    meta = LocationVaultStore.loadMetadata(context)
    LocationVaultStore.saveMetadata(
      context,
      meta.copy(lastUploadedAt = lastUploadedAt, lastError = lastError),
    )

    if (uploadedCount > 0) {
      val battery = BatteryStatusReader.readCurrentStatus(context)
      val latestCreds = UsageSyncVaultStore.loadCredentials(context)
      if (battery != null && latestCreds != null) {
        UsageApiUploader.uploadBatteryWithRefresh(context, latestCreds, battery)
      }
    }

    return uploadedCount
  }

  private fun uploadWithRefresh(
    context: Context,
    credentials: SyncSessionCredentials,
    point: PendingLocationPoint,
  ): UploadAttemptOutcome {
    val firstCode = sendPointRequest(credentials, point)
    if (firstCode != 401) {
      return classifyStatus(firstCode)
    }

    return when (val refresh = UsageApiUploader.refreshSessionLocked(context, credentials)) {
      is RefreshOutcome.Success -> {
        val retryCode = sendPointRequest(refresh.credentials, point)
        if (retryCode == 401) {
          UploadAttemptOutcome.UnauthorizedStop(
            clearCredentials = true,
            reason = "Authorization failed after token refresh.",
          )
        } else {
          classifyStatus(retryCode)
        }
      }
      is RefreshOutcome.Rejected ->
        UploadAttemptOutcome.UnauthorizedStop(
          clearCredentials = true,
          reason = refresh.reason,
        )
      is RefreshOutcome.TransientFailure -> UploadAttemptOutcome.RetryableFailure(refresh.reason)
    }
  }

  private fun classifyStatus(statusCode: Int): UploadAttemptOutcome {
    return when {
      statusCode in 200..299 -> UploadAttemptOutcome.Success(UsageTimeUtils.formatUtcIso())
      statusCode == 403 ->
        UploadAttemptOutcome.UnauthorizedStop(
          clearCredentials = false,
          reason = "Location scope is disabled or sharing is paused on server.",
        )
      statusCode == 404 ->
        UploadAttemptOutcome.UnauthorizedStop(
          clearCredentials = true,
          reason = "This device has been unlinked.",
        )
      statusCode == 400 ->
        UploadAttemptOutcome.UnauthorizedStop(
          clearCredentials = false,
          reason = "Location payload rejected by validation.",
        )
      else -> UploadAttemptOutcome.RetryableFailure("Temporary location upload failure ($statusCode).")
    }
  }

  private fun sendPointRequest(
    credentials: SyncSessionCredentials,
    point: PendingLocationPoint,
  ): Int {
    val body =
      JSONObject()
        .put("latitude", point.latitude)
        .put("longitude", point.longitude)
        .put("accuracyMeters", point.accuracyMeters)
        .put("recordedAt", point.recordedAtIso)

    val conn =
      UsageApiUploader.openValidatedJsonPostConnection(
        "${credentials.apiBaseUrl}/devices/${credentials.deviceId}/location",
        credentials.accessToken,
      )

    return try {
      conn.outputStream.use { os ->
        os.write(body.toString().toByteArray(Charsets.UTF_8))
      }
      conn.responseCode
    } finally {
      conn.disconnect()
    }
  }
}
