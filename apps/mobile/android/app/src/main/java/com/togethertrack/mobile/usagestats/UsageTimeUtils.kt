package com.togethertrack.mobile.usagestats

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class LocalDayWindowBounds(
  val localDateIso: String,
  val timezoneId: String,
  val startTimeMs: Long,
  val endTimeMs: Long,
)

/**
 * API 24-safe time utilities avoiding java.time APIs that require API 26+ or core desugaring.
 */
object UsageTimeUtils {

  fun formatUtcIso(epochMs: Long = System.currentTimeMillis()): String {
    val formatter =
      SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("UTC")
      }
    return formatter.format(Date(epochMs))
  }

  fun currentLocalDayWindow(nowMs: Long = System.currentTimeMillis()): LocalDayWindowBounds {
    val tz = TimeZone.getDefault()
    val cal = Calendar.getInstance(tz).apply {
      timeInMillis = nowMs
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val startMs = cal.timeInMillis
    val dateFormatter =
      SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        timeZone = tz
      }
    return LocalDayWindowBounds(
      localDateIso = dateFormatter.format(Date(startMs)),
      timezoneId = tz.id ?: "UTC",
      startTimeMs = startMs,
      endTimeMs = maxOf(startMs + 1L, nowMs),
    )
  }
}
