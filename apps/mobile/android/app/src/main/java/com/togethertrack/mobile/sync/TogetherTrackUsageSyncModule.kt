package com.togethertrack.mobile.sync

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.togethertrack.mobile.specs.NativeUsageSyncSpec
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

@ReactModule(name = TogetherTrackUsageSyncModule.NAME)
class TogetherTrackUsageSyncModule(reactContext: ReactApplicationContext) :
  NativeUsageSyncSpec(reactContext) {

  private val executor: ExecutorService = Executors.newSingleThreadExecutor()

  override fun getName(): String = NAME

  override fun invalidate() {
    super.invalidate()
    executor.shutdownNow()
  }

  override fun configureSyncSession(
    apiBaseUrl: String,
    deviceId: String,
    accessToken: String,
    refreshToken: String,
    promise: Promise,
  ) {
    executor.execute {
      try {
        UsageSyncVaultStore.saveCredentials(
          reactApplicationContext,
          SyncSessionCredentials(
            apiBaseUrl = apiBaseUrl,
            deviceId = deviceId,
            accessToken = accessToken,
            refreshToken = refreshToken,
          ),
        )
        UsageSyncScheduler.schedulePeriodicSync(reactApplicationContext)
        UsageSyncRunner.runSyncPass(reactApplicationContext)
        promise.resolve(buildStatusMap())
      } catch (_: RuntimeException) {
        promise.reject("SYNC_CONFIG_FAILED", "Unable to configure background sync session.")
      }
    }
  }

  override fun saveSyncSession(
    apiBaseUrl: String,
    deviceId: String,
    accessToken: String,
    refreshToken: String,
    promise: Promise,
  ) {
    executor.execute {
      try {
        UsageSyncVaultStore.saveAccountSession(
          reactApplicationContext,
          SyncSessionCredentials(
            apiBaseUrl = apiBaseUrl,
            deviceId = deviceId,
            accessToken = accessToken,
            refreshToken = refreshToken,
          ),
        )
        promise.resolve(buildStatusMap())
      } catch (_: RuntimeException) {
        promise.reject("SYNC_SESSION_SAVE_FAILED", "Unable to store account session.")
      }
    }
  }

  override fun getSyncSession(promise: Promise) {
    executor.execute {
      val session = UsageSyncVaultStore.loadAccountSession(reactApplicationContext)
      promise.resolve(buildSessionMap(session))
    }
  }

  override fun refreshSyncSession(promise: Promise) {
    executor.execute {
      val current = UsageSyncVaultStore.loadAccountSession(reactApplicationContext)
      if (current == null) {
        promise.resolve(buildSessionMap(null))
        return@execute
      }
      when (val outcome = UsageApiUploader.refreshSessionLocked(reactApplicationContext, current)) {
        is RefreshOutcome.Success -> promise.resolve(buildSessionMap(outcome.credentials))
        is RefreshOutcome.Rejected -> {
          UsageSyncScheduler.cancelAllSyncWork(reactApplicationContext)
          UsageSyncVaultStore.clearAllIncludingAccount(reactApplicationContext)
          promise.reject("SESSION_REVOKED", outcome.reason)
        }
        is RefreshOutcome.TransientFailure ->
          promise.reject("REFRESH_TRANSIENT_FAILURE", outcome.reason)
      }
    }
  }

  override fun setAutoSyncEnabled(enabled: Boolean, promise: Promise) {
    executor.execute {
      ConsentPreferencesStore.setAutoSyncEnabled(reactApplicationContext, enabled)
      if (!enabled) {
        UsageSyncScheduler.cancelAllSyncWork(reactApplicationContext)
      } else {
        val creds = UsageSyncVaultStore.loadCredentials(reactApplicationContext)
        val consent = ConsentPreferencesStore.load(reactApplicationContext)
        if (
          creds != null &&
            consent.disclosureAcceptedAt != null &&
            !consent.sharingPaused &&
            (consent.usageSharingEnabled || consent.locationSharingEnabled)
        ) {
          UsageSyncScheduler.schedulePeriodicSync(reactApplicationContext)
          UsageSyncScheduler.enqueueOpportunisticSync(reactApplicationContext)
        }
      }
      promise.resolve(buildStatusMap())
    }
  }

  override fun isBatteryOptimizationIgnored(promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
      promise.resolve(true)
      return
    }
    val pm = reactApplicationContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
    promise.resolve(pm?.isIgnoringBatteryOptimizations(reactApplicationContext.packageName) ?: false)
  }

  override fun openBatteryOptimizationSettings(promise: Promise) {
    val context = reactApplicationContext
    val intent =
      Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
    try {
      context.startActivity(intent)
      promise.resolve(true)
    } catch (_: RuntimeException) {
      promise.resolve(false)
    }
  }

  override fun triggerOpportunisticSync(promise: Promise) {
    executor.execute {
      try {
        val outcome = UsageSyncRunner.runSyncPass(reactApplicationContext)
        if (outcome == UsageSyncRunner.OUTCOME_RETRY) {
          UsageSyncScheduler.enqueueOpportunisticSync(reactApplicationContext)
        }
        promise.resolve(buildStatusMap())
      } catch (_: RuntimeException) {
        promise.reject("SYNC_FAILED", "Unable to execute opportunistic usage sync.")
      }
    }
  }

  override fun getSyncStatus(promise: Promise) {
    executor.execute {
      promise.resolve(buildStatusMap())
    }
  }

  override fun clearSyncState(promise: Promise) {
    executor.execute {
      UsageSyncScheduler.cancelAllSyncWork(reactApplicationContext)
      UsageSyncVaultStore.clearAll(reactApplicationContext)
      promise.resolve(buildStatusMap())
    }
  }

  override fun clearAccountSession(promise: Promise) {
    executor.execute {
      UsageSyncScheduler.cancelAllSyncWork(reactApplicationContext)
      UsageSyncVaultStore.clearAllIncludingAccount(reactApplicationContext)
      promise.resolve(buildStatusMap())
    }
  }

  private fun buildSessionMap(session: SyncSessionCredentials?): WritableMap =
    Arguments.createMap().apply {
      putBoolean("configured", session != null)
      if (session != null) {
        putString("apiBaseUrl", session.apiBaseUrl)
        putString("deviceId", session.deviceId.ifBlank { null })
        putString("accessToken", session.accessToken)
        putString("refreshToken", session.refreshToken)
      } else {
        putNull("apiBaseUrl")
        putNull("deviceId")
        putNull("accessToken")
        putNull("refreshToken")
      }
    }

  private fun buildStatusMap(): WritableMap {
    val creds = UsageSyncVaultStore.loadCredentials(reactApplicationContext)
    val meta = UsageSyncVaultStore.loadMetadata(reactApplicationContext)
    val queue = UsageSyncVaultStore.loadQueue(reactApplicationContext)
    val autoSyncEnabled = ConsentPreferencesStore.isAutoSyncEnabled(reactApplicationContext)

    return Arguments.createMap().apply {
      putBoolean("configured", creds != null)
      putBoolean("periodicScheduled", meta.periodicScheduled)
      putBoolean("autoSyncEnabled", autoSyncEnabled)
      putInt("pendingCount", queue.size)
      if (meta.lastSuccessfulSyncAt != null) {
        putString("lastSuccessfulSyncAt", meta.lastSuccessfulSyncAt)
      } else {
        putNull("lastSuccessfulSyncAt")
      }
      if (meta.lastSyncAttemptAt != null) {
        putString("lastSyncAttemptAt", meta.lastSyncAttemptAt)
      } else {
        putNull("lastSyncAttemptAt")
      }
      if (meta.lastSyncError != null) {
        putString("lastSyncError", meta.lastSyncError)
      } else {
        putNull("lastSyncError")
      }
    }
  }

  companion object {
    const val NAME = NativeUsageSyncSpec.NAME
  }
}
