package com.togethertrack.mobile.location

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocationCadencePolicyTest {

  @Test
  fun clampsIntervalMinutesToConservativeBounds() {
    assertEquals(20, LocationCadencePolicy.clampIntervalMinutes(null))
    assertEquals(15, LocationCadencePolicy.clampIntervalMinutes(1))
    assertEquals(25, LocationCadencePolicy.clampIntervalMinutes(25))
    assertEquals(60, LocationCadencePolicy.clampIntervalMinutes(240))
  }

  @Test
  fun validatesCoordinatesAndDeduplicatesPendingQueue() {
    assertTrue(LocationCadencePolicy.isValidCoordinateSample(37.422, -122.084, 15.0))
    assertFalse(LocationCadencePolicy.isValidCoordinateSample(95.0, 0.0, 15.0))
    assertFalse(LocationCadencePolicy.isValidCoordinateSample(37.0, 181.0, 15.0))
    assertFalse(LocationCadencePolicy.isValidCoordinateSample(37.0, -122.0, -1.0))

    val p1 = PendingLocationPoint(37.42, -122.08, 12.0, "2026-12-06T10:00:00.000Z")
    val p1Dup = PendingLocationPoint(37.421, -122.081, 10.0, "2026-12-06T10:00:00.000Z")
    val p2 = PendingLocationPoint(37.43, -122.09, 14.0, "2026-12-06T10:20:00.000Z")

    val after1 = LocationCadencePolicy.upsertAndBoundQueue(emptyList(), p1)
    val afterDup = LocationCadencePolicy.upsertAndBoundQueue(after1, p1Dup)
    val after2 = LocationCadencePolicy.upsertAndBoundQueue(afterDup, p2)

    assertEquals(2, after2.size)
    assertEquals("2026-12-06T10:20:00.000Z", after2[1].recordedAtIso)
  }
}
