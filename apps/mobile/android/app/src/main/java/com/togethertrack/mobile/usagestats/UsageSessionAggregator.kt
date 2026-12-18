package com.togethertrack.mobile.usagestats

import kotlin.math.roundToInt

/**
 * Pure Kotlin session-duration aggregator over chronological Android UsageEvents.
 *
 * Isolates time-window aggregation from Android framework classes so session stitching,
 * screen-off flushes, and partial boundary detection are deterministic and unit-testable.
 */
object UsageSessionAggregator {

  private const val DEFAULT_MAX_APPS = 100
  private const val MILLIS_PER_MINUTE = 60_000.0
  private const val DEFAULT_CLASS_KEY = "__default__"

  fun aggregate(
    events: List<UsageEventSample>,
    startTimeMs: Long,
    endTimeMs: Long,
    resolveDisplayName: (String) -> String = { it },
    maxApps: Int = DEFAULT_MAX_APPS,
  ): UsageAggregationSummary {
    require(startTimeMs >= 0L) { "startTimeMs must be non-negative." }
    require(endTimeMs > startTimeMs) { "endTimeMs must be strictly greater than startTimeMs." }
    require(maxApps > 0) { "maxApps must be positive." }

    val windowEvents =
      events
        .asSequence()
        .filter { it.timestampMs in 0L..endTimeMs }
        .sortedBy { it.timestampMs }
        .toList()

    val activeClassesByPkg = LinkedHashMap<String, MutableSet<String>>()
    val packageStartByPkg = LinkedHashMap<String, Long>()
    val durationByPackage = LinkedHashMap<String, Long>()
    var sawClosingWithoutOpen = false

    fun recordDuration(pkg: String, openAtMs: Long, closeAtMs: Long) {
      val clampedStart = maxOf(openAtMs, startTimeMs)
      if (closeAtMs > clampedStart) {
        durationByPackage[pkg] = (durationByPackage[pkg] ?: 0L) + (closeAtMs - clampedStart)
      }
    }

    fun flushAllActiveSessions(closeTimestampMs: Long) {
      for ((pkg, openAtMs) in packageStartByPkg) {
        recordDuration(pkg, openAtMs, closeTimestampMs)
      }
      packageStartByPkg.clear()
      activeClassesByPkg.clear()
    }

    for (sample in windowEvents) {
      val pkg = sample.packageName.trim()
      val clsKey = sample.className.trim().ifEmpty { DEFAULT_CLASS_KEY }
      when (sample.kind) {
        UsageEventKind.FOREGROUND -> {
          if (pkg.isEmpty()) continue
          val classes = activeClassesByPkg.getOrPut(pkg) { LinkedHashSet() }
          classes.add(clsKey)
          if (!packageStartByPkg.containsKey(pkg)) {
            packageStartByPkg[pkg] = sample.timestampMs
          }
        }
        UsageEventKind.BACKGROUND -> {
          if (pkg.isEmpty()) continue
          val classes = activeClassesByPkg[pkg]
          if (classes == null || classes.isEmpty()) {
            if (sample.timestampMs >= startTimeMs) {
              sawClosingWithoutOpen = true
            }
            continue
          }

          val removed = classes.remove(clsKey)
          if (!removed && sample.className.isBlank()) {
            classes.clear()
          }
          if (classes.isEmpty()) {
            activeClassesByPkg.remove(pkg)
            val openAtMs = packageStartByPkg.remove(pkg)
            if (openAtMs != null) {
              recordDuration(pkg, openAtMs, sample.timestampMs)
            }
          }
        }
        UsageEventKind.SCREEN_OFF,
        UsageEventKind.KEYGUARD_SHOWN,
        UsageEventKind.SHUTDOWN -> {
          flushAllActiveSessions(sample.timestampMs)
        }
        UsageEventKind.SCREEN_ON -> {
          // Screen-on does not start an app session on its own; foreground app events follow.
        }
      }
    }

    // Close apps still actively in the foreground at the end of the requested range.
    flushAllActiveSessions(endTimeMs)

    val allApps =
      durationByPackage
        .entries
        .filter { it.value > 0L }
        .map { (pkg, durationMs) ->
          val resolved = resolveDisplayName(pkg).trim().ifEmpty { pkg }
          UsageAppTotal(
            packageName = pkg,
            displayName = resolved,
            foregroundDurationMs = durationMs,
            foregroundMinutes = (durationMs / MILLIS_PER_MINUTE).roundToInt(),
          )
        }
        .sortedByDescending { it.foregroundDurationMs }

    val totalForegroundMs = allApps.sumOf { it.foregroundDurationMs }
    val totalForegroundMinutes = (totalForegroundMs / MILLIS_PER_MINUTE).roundToInt()
    val boundedApps = allApps.take(maxApps)

    val partialMessage =
      if (sawClosingWithoutOpen) {
        "Some foreground activity began before this time range; opening duration prior to the window start is excluded."
      } else {
        null
      }

    val status =
      when {
        partialMessage != null -> AggregatedUsageStatus.PARTIAL
        boundedApps.isEmpty() -> AggregatedUsageStatus.EMPTY
        else -> AggregatedUsageStatus.AVAILABLE
      }

    return UsageAggregationSummary(
      status = status,
      totalForegroundMs = totalForegroundMs,
      totalForegroundMinutes = totalForegroundMinutes,
      apps = boundedApps,
      warningMessage = partialMessage,
    )
  }
}
