package com.togethertrack.mobile.location

data class PendingLocationPoint(
  val latitude: Double,
  val longitude: Double,
  val accuracyMeters: Double,
  val recordedAtIso: String,
)

object LocationCadencePolicy {

  const val MIN_INTERVAL_MINUTES = 15
  const val DEFAULT_INTERVAL_MINUTES = 20
  const val MAX_INTERVAL_MINUTES = 60
  const val MAX_ACCURACY_METERS = 50_000.0
  const val MAX_QUEUED_POINTS = 50

  fun clampIntervalMinutes(requestedMinutes: Int?): Int {
    if (requestedMinutes == null) {
      return DEFAULT_INTERVAL_MINUTES
    }
    return requestedMinutes.coerceIn(MIN_INTERVAL_MINUTES, MAX_INTERVAL_MINUTES)
  }

  fun isValidCoordinateSample(
    latitude: Double,
    longitude: Double,
    accuracyMeters: Double,
  ): Boolean {
    if (!latitude.isFinite() || !longitude.isFinite() || !accuracyMeters.isFinite()) {
      return false
    }
    if (latitude < -90.0 || latitude > 90.0) {
      return false
    }
    if (longitude < -180.0 || longitude > 180.0) {
      return false
    }
    return accuracyMeters in 0.0..MAX_ACCURACY_METERS
  }

  fun upsertAndBoundQueue(
    existing: List<PendingLocationPoint>,
    candidate: PendingLocationPoint,
    maxPoints: Int = MAX_QUEUED_POINTS,
  ): List<PendingLocationPoint> {
    if (!isValidCoordinateSample(candidate.latitude, candidate.longitude, candidate.accuracyMeters)) {
      return existing
    }
    val deduped = existing.filterNot { it.recordedAtIso == candidate.recordedAtIso } + candidate
    val sorted = deduped.sortedBy { it.recordedAtIso }
    return if (sorted.size > maxPoints) {
      sorted.takeLast(maxPoints)
    } else {
      sorted
    }
  }
}
