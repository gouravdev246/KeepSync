package com.togethertrack.mobile.sync

import com.togethertrack.mobile.usagestats.UsageAppTotal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SyncQueueLogicTest {

  private fun sampleRecord(
    date: String,
    minutes: Int,
    collectedAtIso: String,
  ): PendingUsageRecord =
    PendingUsageRecord(
      deviceId = "dev-1",
      localDate = date,
      timezone = "UTC",
      totalForegroundMinutes = minutes,
      apps = listOf(UsageAppTotal("com.example.docs", "Docs", minutes * 60_000L, minutes)),
      collectedAtIso = collectedAtIso,
    )

  @Test
  fun deduplicatesSameDeviceAndDateAndProtectsNewerSnapshots() {
    val first = sampleRecord("2026-12-06", 30, "2026-12-06T12:00:00Z")
    val newer = sampleRecord("2026-12-06", 75, "2026-12-06T16:00:00Z")
    val olderRetry = sampleRecord("2026-12-06", 20, "2026-12-06T10:00:00Z")
    val nextDay = sampleRecord("2026-12-07", 15, "2026-12-07T01:00:00Z")

    val afterFirst = SyncQueueLogic.upsertAndDeduplicate(emptyList(), first)
    val afterNewer = SyncQueueLogic.upsertAndDeduplicate(afterFirst, newer)
    assertEquals(1, afterNewer.size)
    assertEquals(75, afterNewer.single().totalForegroundMinutes)

    val afterOlder = SyncQueueLogic.upsertAndDeduplicate(afterNewer, olderRetry)
    assertEquals(1, afterOlder.size)
    assertEquals(75, afterOlder.single().totalForegroundMinutes)

    val afterNextDay = SyncQueueLogic.upsertAndDeduplicate(afterOlder, nextDay)
    assertEquals(2, afterNextDay.size)
    assertEquals("2026-12-06", afterNextDay[0].localDate)
    assertEquals("2026-12-07", afterNextDay[1].localDate)
  }

  @Test
  fun computesExponentialBackoffCappedAtMaxDelay() {
    val retry1 = SyncQueueLogic.computeBackoffDelayMs(1)
    val retry2 = SyncQueueLogic.computeBackoffDelayMs(2)
    val retry3 = SyncQueueLogic.computeBackoffDelayMs(3)
    val capped = SyncQueueLogic.computeBackoffDelayMs(15)

    assertEquals(30_000L, retry1)
    assertEquals(60_000L, retry2)
    assertEquals(120_000L, retry3)
    assertEquals(3_600_000L, capped)

    val updated =
      SyncQueueLogic.markRetryFailure(
        listOf(sampleRecord("2026-12-06", 40, "2026-12-06T12:00:00Z")),
        "dev-1",
        "2026-12-06",
        "Offline",
        1_000_000L,
      )
    assertEquals(1, updated.single().attempts)
    assertTrue(updated.single().nextAttemptAtMs >= 1_030_000L)
  }
}
