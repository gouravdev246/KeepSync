package com.togethertrack.mobile.usagestats

import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.togethertrack.mobile.specs.NativeUsageStatsSpec
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

@ReactModule(name = TogetherTrackUsageStatsModule.NAME)
class TogetherTrackUsageStatsModule(reactContext: ReactApplicationContext) :
  NativeUsageStatsSpec(reactContext) {

  private val workerExecutor: ExecutorService = Executors.newSingleThreadExecutor()

  override fun getName(): String = NAME

  override fun invalidate() {
    super.invalidate()
    workerExecutor.shutdownNow()
  }

  override fun getUsageAccessStatus(promise: Promise) {
    val context = reactApplicationContext
    val status = UsageAccessChecker.checkUsageAccess(context)
    val canOpen = UsageAccessChecker.canOpenUsageAccessSettings(context)
    val reason =
      when (status) {
        UsageAccessPermissionStatus.GRANTED ->
          "Android Usage Access is granted. Local screen-time summaries can be read on demand."
        UsageAccessPermissionStatus.DENIED ->
          "Usage Access is not granted. Review the disclosure and enable it in Android Settings when ready."
        UsageAccessPermissionStatus.UNAVAILABLE ->
          "AppOps Usage Access service is unavailable on this Android runtime."
      }

    val result =
      Arguments.createMap().apply {
        putString("status", status.wireValue)
        putBoolean("canOpenSettings", canOpen)
        putString("checkedAtIso", UsageTimeUtils.formatUtcIso())
        putInt("androidSdkInt", Build.VERSION.SDK_INT)
        putString("reason", reason)
      }
    promise.resolve(result)
  }

  override fun openUsageAccessSettings(promise: Promise) {
    val launchResult = UsageAccessChecker.openUsageAccessSettings(reactApplicationContext)
    val result =
      Arguments.createMap().apply {
        putBoolean("opened", launchResult.opened)
        putBoolean("usedPackageSpecificIntent", launchResult.usedPackageSpecificIntent)
        putString("message", launchResult.message)
      }
    promise.resolve(result)
  }

  override fun queryUsageSummary(startTimeMs: Double, endTimeMs: Double, promise: Promise) {
    if (!startTimeMs.isFinite() || !endTimeMs.isFinite()) {
      promise.reject("INVALID_RANGE", "Usage query timestamps must be finite numbers.")
      return
    }

    val start = startTimeMs.toLong()
    val end = endTimeMs.toLong()
    if (start < 0L || end <= start) {
      promise.reject(
        "INVALID_RANGE",
        "Usage query requires a positive time window with endTimeMs > startTimeMs.",
      )
      return
    }

    if (end - start > MAX_QUERY_WINDOW_MS) {
      promise.reject("INVALID_RANGE", "Usage query window cannot exceed 31 days.")
      return
    }

    workerExecutor.execute {
      try {
        val summary = UsageStatsCollector.collectUsageSummary(reactApplicationContext, start, end)
        val appArray = Arguments.createArray()
        for (app in summary.apps) {
          appArray.pushMap(
            Arguments.createMap().apply {
              putString("packageName", app.packageName)
              putString("displayName", app.displayName)
              putDouble("foregroundDurationMs", app.foregroundDurationMs.toDouble())
              putInt("foregroundMinutes", app.foregroundMinutes)
            },
          )
        }

        val response =
          Arguments.createMap().apply {
            putString("status", summary.status)
            putString("permissionStatus", summary.permissionStatus.wireValue)
            putDouble("startTimeMs", summary.startTimeMs.toDouble())
            putDouble("endTimeMs", summary.endTimeMs.toDouble())
            putString("timezone", summary.timezone)
            putString("collectedAt", summary.collectedAtIso)
            putDouble("totalForegroundMs", summary.totalForegroundMs.toDouble())
            putInt("totalForegroundMinutes", summary.totalForegroundMinutes)
            putInt("appCount", summary.apps.size)
            putArray("apps", appArray)
            if (summary.warningMessage != null) {
              putString("warningMessage", summary.warningMessage)
            } else {
              putNull("warningMessage")
            }
          }
        promise.resolve(response)
      } catch (_: RuntimeException) {
        promise.reject(
          "USAGE_QUERY_FAILED",
          "Unable to read Android usage statistics for the requested window.",
        )
      }
    }
  }

  companion object {
    const val NAME = NativeUsageStatsSpec.NAME
    private const val MAX_QUERY_WINDOW_MS = 31L * 24L * 60L * 60L * 1000L
  }
}
