package com.togethertrack.mobile.usagestats

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import java.util.TimeZone

data class CollectedUsageSummary(
  val status: String,
  val permissionStatus: UsageAccessPermissionStatus,
  val startTimeMs: Long,
  val endTimeMs: Long,
  val timezone: String,
  val collectedAtIso: String,
  val totalForegroundMs: Long,
  val totalForegroundMinutes: Int,
  val apps: List<UsageAppTotal>,
  val warningMessage: String?,
)

object UsageStatsCollector {

  private const val PRE_WINDOW_LOOKBACK_MS = 12L * 60L * 60L * 1000L

  fun collectUsageSummary(
    context: Context,
    startTimeMs: Long,
    endTimeMs: Long,
  ): CollectedUsageSummary {
    val timezoneId = TimeZone.getDefault().id ?: "UTC"
    val nowIso = UsageTimeUtils.formatUtcIso()
    val permissionStatus = UsageAccessChecker.checkUsageAccess(context)

    if (permissionStatus != UsageAccessPermissionStatus.GRANTED) {
      val status =
        if (permissionStatus == UsageAccessPermissionStatus.DENIED) {
          "permission_required"
        } else {
          "unavailable"
        }
      val warning =
        if (permissionStatus == UsageAccessPermissionStatus.DENIED) {
          "Usage Access is disabled in Android Settings. Enable Usage Access only after reviewing the disclosure."
        } else {
          "Android Usage Access service is unavailable on this device."
        }

      return CollectedUsageSummary(
        status = status,
        permissionStatus = permissionStatus,
        startTimeMs = startTimeMs,
        endTimeMs = endTimeMs,
        timezone = timezoneId,
        collectedAtIso = nowIso,
        totalForegroundMs = 0L,
        totalForegroundMinutes = 0,
        apps = emptyList(),
        warningMessage = warning,
      )
    }

    val usageStatsManager =
      context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
        ?: return CollectedUsageSummary(
          status = "unavailable",
          permissionStatus = UsageAccessPermissionStatus.UNAVAILABLE,
          startTimeMs = startTimeMs,
          endTimeMs = endTimeMs,
          timezone = timezoneId,
          collectedAtIso = nowIso,
          totalForegroundMs = 0L,
          totalForegroundMinutes = 0,
          apps = emptyList(),
          warningMessage = "Android UsageStatsManager system service is unavailable.",
        )

    val eventSamples = ArrayList<UsageEventSample>()
    val lookbackStartMs = maxOf(0L, startTimeMs - PRE_WINDOW_LOOKBACK_MS)
    try {
      val usageEvents =
        usageStatsManager.queryEvents(lookbackStartMs, endTimeMs)
          ?: return CollectedUsageSummary(
            status = "unavailable",
            permissionStatus = permissionStatus,
            startTimeMs = startTimeMs,
            endTimeMs = endTimeMs,
            timezone = timezoneId,
            collectedAtIso = nowIso,
            totalForegroundMs = 0L,
            totalForegroundMinutes = 0,
            apps = emptyList(),
            warningMessage =
              "Android did not return a usage event stream (device may still be locked after boot).",
          )

      val event = UsageEvents.Event()
      while (usageEvents.hasNextEvent()) {
        usageEvents.getNextEvent(event)
        val mappedKind = mapEventType(event.eventType) ?: continue
        val packageName = event.packageName ?: ""
        eventSamples.add(
          UsageEventSample(
            packageName = packageName,
            kind = mappedKind,
            timestampMs = event.timeStamp,
            className = event.className ?: "",
          ),
        )
      }
    } catch (_: SecurityException) {
      return CollectedUsageSummary(
        status = "permission_required",
        permissionStatus = UsageAccessPermissionStatus.DENIED,
        startTimeMs = startTimeMs,
        endTimeMs = endTimeMs,
        timezone = timezoneId,
        collectedAtIso = nowIso,
        totalForegroundMs = 0L,
        totalForegroundMinutes = 0,
        apps = emptyList(),
        warningMessage = "Usage Access was revoked while reading usage statistics.",
      )
    }

    val labelCache = HashMap<String, String>()
    val pm = context.packageManager

    val summary =
      UsageSessionAggregator.aggregate(
        events = eventSamples,
        startTimeMs = startTimeMs,
        endTimeMs = endTimeMs,
        resolveDisplayName = { pkg ->
          labelCache.getOrPut(pkg) { resolvePackageLabel(pm, pkg) }
        },
      )

    return CollectedUsageSummary(
      status = summary.status.wireValue,
      permissionStatus = permissionStatus,
      startTimeMs = startTimeMs,
      endTimeMs = endTimeMs,
      timezone = timezoneId,
      collectedAtIso = nowIso,
      totalForegroundMs = summary.totalForegroundMs,
      totalForegroundMinutes = summary.totalForegroundMinutes,
      apps = summary.apps,
      warningMessage = summary.warningMessage,
    )
  }

  private fun mapEventType(eventType: Int): UsageEventKind? {
    @Suppress("DEPRECATION")
    if (eventType == UsageEvents.Event.MOVE_TO_FOREGROUND) {
      return UsageEventKind.FOREGROUND
    }
    @Suppress("DEPRECATION")
    if (eventType == UsageEvents.Event.MOVE_TO_BACKGROUND) {
      return UsageEventKind.BACKGROUND
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      when (eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> return UsageEventKind.FOREGROUND
        // Do not map ACTIVITY_STOPPED to BACKGROUND: when switching screens inside an app, the
        // previous activity emits ACTIVITY_STOPPED after the new activity already resumed.
        UsageEvents.Event.ACTIVITY_PAUSED -> return UsageEventKind.BACKGROUND
        UsageEvents.Event.DEVICE_SHUTDOWN -> return UsageEventKind.SHUTDOWN
      }
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      when (eventType) {
        UsageEvents.Event.SCREEN_NON_INTERACTIVE -> return UsageEventKind.SCREEN_OFF
        UsageEvents.Event.SCREEN_INTERACTIVE -> return UsageEventKind.SCREEN_ON
        UsageEvents.Event.KEYGUARD_SHOWN -> return UsageEventKind.KEYGUARD_SHOWN
      }
    }

    return null
  }

  private fun resolvePackageLabel(pm: PackageManager?, packageName: String): String {
    if (pm == null || packageName.isBlank()) {
      return packageName
    }
    return try {
      val info =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0L))
        } else {
          @Suppress("DEPRECATION")
          pm.getApplicationInfo(packageName, 0)
        }
      pm.getApplicationLabel(info)?.toString()?.trim()?.ifEmpty { packageName } ?: packageName
    } catch (_: PackageManager.NameNotFoundException) {
      packageName
    } catch (_: RuntimeException) {
      packageName
    }
  }
}
