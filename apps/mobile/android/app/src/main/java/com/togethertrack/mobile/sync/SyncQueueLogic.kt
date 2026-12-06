package com.togethertrack.mobile.sync

import com.togethertrack.mobile.usagestats.UsageAppTotal
import kotlin.math.min
import kotlin.math.pow

data class PendingUsageRecord(
  val deviceId: String,
  val localDate: String,
  val timezone: String,
  val totalForegroundMinutes: Int,
  val apps: List<UsageAppTotal>,
  val collectedAtIso: String,
  val attempts: Int = 0,
  val nextAttemptAtMs: Long = 0L,
  val lastError: String? = null,
)

object SyncQueueLogic {

  private const val DEFAULT_MAX_QUEUE_ENTRIES = 30
  private const val DEFAULT_BASE_BACKOFF_MS = 30_000L
  private const val DEFAULT_MAX_BACKOFF_MS = 3_600_000L

  fun upsertAndDeduplicate(
    existing: List<PendingUsageRecord>,
    candidate: PendingUsageRecord,
    maxEntries: Int = DEFAULT_MAX_QUEUE_ENTRIES,
  ): List<PendingUsageRecord> {
    require(maxEntries > 0) { "maxEntries must be positive." }

    val mutable = existing.toMutableList()
    val matchIndex =
      mutable.indexOfFirst {
        it.deviceId == candidate.deviceId && it.localDate == candidate.localDate
      }

    if (matchIndex >= 0) {
      val current = mutable[matchIndex]
      if (current.collectedAtIso > candidate.collectedAtIso) {
        return mutable
      }
      mutable[matchIndex] =
        candidate.copy(
          attempts = current.attempts,
          nextAttemptAtMs = current.nextAttemptAtMs,
          lastError = current.lastError,
        )
    } else {
      mutable.add(candidate)
    }

    val sorted = mutable.sortedBy { it.localDate }
    return if (sorted.size > maxEntries) {
      sorted.takeLast(maxEntries)
    } else {
      sorted
    }
  }

  fun computeBackoffDelayMs(
    attemptNumber: Int,
    baseDelayMs: Long = DEFAULT_BASE_BACKOFF_MS,
    maxDelayMs: Long = DEFAULT_MAX_BACKOFF_MS,
  ): Long {
    val safeAttempt = attemptNumber.coerceAtLeast(1)
    val exponent = (safeAttempt - 1).coerceAtMost(20)
    val factor = 2.0.pow(exponent.toDouble()).toLong()
    val candidate = baseDelayMs * factor
    return min(maxDelayMs, candidate.coerceAtLeast(baseDelayMs))
  }

  fun markRetryFailure(
    existing: List<PendingUsageRecord>,
    deviceId: String,
    localDate: String,
    errorMessage: String,
    nowMs: Long,
  ): List<PendingUsageRecord> {
    return existing.map { item ->
      if (item.deviceId == deviceId && item.localDate == localDate) {
        val nextAttempts = item.attempts + 1
        val delayMs = computeBackoffDelayMs(nextAttempts)
        item.copy(
          attempts = nextAttempts,
          nextAttemptAtMs = nowMs + delayMs,
          lastError = errorMessage,
        )
      } else {
        item
      }
    }
  }

  fun removeRecord(
    existing: List<PendingUsageRecord>,
    deviceId: String,
    localDate: String,
  ): List<PendingUsageRecord> =
    existing.filterNot { it.deviceId == deviceId && it.localDate == localDate }
}
