package com.togethertrack.mobile.usagestats

enum class UsageEventKind {
  FOREGROUND,
  BACKGROUND,
  SCREEN_OFF,
  SCREEN_ON,
  KEYGUARD_SHOWN,
  SHUTDOWN,
}

data class UsageEventSample(
  val packageName: String,
  val kind: UsageEventKind,
  val timestampMs: Long,
  val className: String = "",
)

data class UsageAppTotal(
  val packageName: String,
  val displayName: String,
  val foregroundDurationMs: Long,
  val foregroundMinutes: Int,
)

enum class AggregatedUsageStatus(val wireValue: String) {
  AVAILABLE("available"),
  EMPTY("empty"),
  PARTIAL("partial"),
}

data class UsageAggregationSummary(
  val status: AggregatedUsageStatus,
  val totalForegroundMs: Long,
  val totalForegroundMinutes: Int,
  val apps: List<UsageAppTotal>,
  val warningMessage: String?,
)
