package com.togethertrack.mobile.usagestats

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UsageSessionAggregatorTest {

  @Test
  fun emptyEvents_returnsEmptyStatusAndZeroTotals() {
    val summary =
      UsageSessionAggregator.aggregate(
        events = emptyList(),
        startTimeMs = 1_000L,
        endTimeMs = 61_000L,
      )

    assertEquals(AggregatedUsageStatus.EMPTY, summary.status)
    assertEquals(0L, summary.totalForegroundMs)
    assertEquals(0, summary.totalForegroundMinutes)
    assertTrue(summary.apps.isEmpty())
    assertNull(summary.warningMessage)
  }

  @Test
  fun aggregatesMultipleAppsAndSortsDescending() {
    val start = 0L
    val end = 300_000L
    val events =
      listOf(
        UsageEventSample("com.example.notes", UsageEventKind.FOREGROUND, 10_000L),
        UsageEventSample("com.example.notes", UsageEventKind.BACKGROUND, 70_000L), // 60s
        UsageEventSample("com.example.maps", UsageEventKind.FOREGROUND, 80_000L),
        UsageEventSample("com.example.maps", UsageEventKind.BACKGROUND, 200_000L), // 120s
      )

    val labels =
      mapOf(
        "com.example.notes" to "Notes",
        "com.example.maps" to "Maps",
      )

    val summary =
      UsageSessionAggregator.aggregate(
        events = events,
        startTimeMs = start,
        endTimeMs = end,
        resolveDisplayName = { pkg -> labels[pkg] ?: pkg },
      )

    assertEquals(AggregatedUsageStatus.AVAILABLE, summary.status)
    assertEquals(180_000L, summary.totalForegroundMs)
    assertEquals(3, summary.totalForegroundMinutes)
    assertEquals(2, summary.apps.size)
    assertEquals("Maps", summary.apps[0].displayName)
    assertEquals(120_000L, summary.apps[0].foregroundDurationMs)
    assertEquals(2, summary.apps[0].foregroundMinutes)
    assertEquals("Notes", summary.apps[1].displayName)
    assertEquals(60_000L, summary.apps[1].foregroundDurationMs)
    assertEquals(1, summary.apps[1].foregroundMinutes)
  }

  @Test
  fun closesActiveSessionsOnScreenOffAndKeyguardShown() {
    val events =
      listOf(
        UsageEventSample("com.example.reader", UsageEventKind.FOREGROUND, 10_000L),
        // User turns screen off 60s later without explicit background event
        UsageEventSample("android", UsageEventKind.SCREEN_OFF, 70_000L),
        UsageEventSample("android", UsageEventKind.SCREEN_ON, 200_000L),
        UsageEventSample("com.example.reader", UsageEventKind.FOREGROUND, 210_000L),
        UsageEventSample("android", UsageEventKind.KEYGUARD_SHOWN, 240_000L), // +30s
      )

    val summary =
      UsageSessionAggregator.aggregate(
        events = events,
        startTimeMs = 0L,
        endTimeMs = 500_000L,
      )

    assertEquals(AggregatedUsageStatus.AVAILABLE, summary.status)
    assertEquals(90_000L, summary.totalForegroundMs)
    assertEquals(2, summary.totalForegroundMinutes)
    assertEquals(90_000L, summary.apps.single().foregroundDurationMs)
  }

  @Test
  fun unmatchedBackgroundEvent_marksPartialWithoutCrashing() {
    val events =
      listOf(
        UsageEventSample("com.example.browser", UsageEventKind.BACKGROUND, 15_000L),
        UsageEventSample("com.example.browser", UsageEventKind.FOREGROUND, 20_000L),
        UsageEventSample("com.example.browser", UsageEventKind.BACKGROUND, 80_000L),
      )

    val summary =
      UsageSessionAggregator.aggregate(
        events = events,
        startTimeMs = 10_000L,
        endTimeMs = 100_000L,
      )

    assertEquals(AggregatedUsageStatus.PARTIAL, summary.status)
    assertEquals(60_000L, summary.totalForegroundMs)
    assertTrue(summary.warningMessage?.contains("before this time range") == true)
  }

  @Test
  fun multiActivityOverlapInSamePackage_preservesContinuousForegroundTime() {
    val events =
      listOf(
        UsageEventSample("com.whatsapp", UsageEventKind.FOREGROUND, 10_000L, "HomeActivity"),
        // Second activity resumes slightly before first activity pauses (Android multi-resume)
        UsageEventSample("com.whatsapp", UsageEventKind.FOREGROUND, 70_000L, "ChatActivity"),
        UsageEventSample("com.whatsapp", UsageEventKind.BACKGROUND, 70_050L, "HomeActivity"),
        UsageEventSample("com.whatsapp", UsageEventKind.BACKGROUND, 310_000L, "ChatActivity"),
      )

    val summary =
      UsageSessionAggregator.aggregate(
        events = events,
        startTimeMs = 0L,
        endTimeMs = 400_000L,
      )

    assertEquals(AggregatedUsageStatus.AVAILABLE, summary.status)
    assertEquals(300_000L, summary.totalForegroundMs)
    assertEquals(5, summary.totalForegroundMinutes)
  }

  @Test
  fun sessionStartedBeforeWindowMidnight_clampsStartAndCountsInWindowTime() {
    val events =
      listOf(
        // Session began 2 minutes before midnight (startTimeMs = 200_000L) and ended 5 minutes after
        UsageEventSample("com.whatsapp", UsageEventKind.FOREGROUND, 80_000L, "ChatActivity"),
        UsageEventSample("com.whatsapp", UsageEventKind.BACKGROUND, 500_000L, "ChatActivity"),
      )

    val summary =
      UsageSessionAggregator.aggregate(
        events = events,
        startTimeMs = 200_000L,
        endTimeMs = 600_000L,
      )

    assertEquals(AggregatedUsageStatus.AVAILABLE, summary.status)
    assertEquals(300_000L, summary.totalForegroundMs)
    assertEquals(5, summary.totalForegroundMinutes)
    assertNull(summary.warningMessage)
  }

  @Test(expected = IllegalArgumentException::class)
  fun invalidRange_throwsIllegalArgumentException() {
    UsageSessionAggregator.aggregate(
      events = emptyList(),
      startTimeMs = 50_000L,
      endTimeMs = 50_000L,
    )
  }
}
