package com.togethertrack.mobile.sync

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.togethertrack.mobile.specs.NativeUsageSyncSpec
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

  private fun buildStatusMap(): WritableMap {
    val creds = UsageSyncVaultStore.loadCredentials(reactApplicationContext)
    val meta = UsageSyncVaultStore.loadMetadata(reactApplicationContext)
    val queue = UsageSyncVaultStore.loadQueue(reactApplicationContext)

    return Arguments.createMap().apply {
      putBoolean("configured", creds != null)
      putBoolean("periodicScheduled", meta.periodicScheduled)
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
