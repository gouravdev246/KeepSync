package com.togethertrack.mobile.location

import android.content.Context
import com.togethertrack.mobile.sync.SecureSyncVault
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

data class LocationServiceMetaSnapshot(
  val serviceRunning: Boolean,
  val intervalMinutes: Int,
  val lastRecordedAt: String?,
  val lastUploadedAt: String?,
  val lastError: String?,
)

object LocationVaultStore {

  private const val QUEUE_FILE = "togethertrack_location_queue.enc"
  private const val META_FILE = "togethertrack_location_meta.enc"
  private val lock = Any()

  fun loadQueue(context: Context): List<PendingLocationPoint> {
    synchronized(lock) {
      val raw = SecureSyncVault.readDecryptedUtf8(context, QUEUE_FILE) ?: return emptyList()
      return try {
        val arr = JSONArray(raw)
        val result = ArrayList<PendingLocationPoint>(arr.length())
        for (i in 0 until arr.length()) {
          val obj = arr.optJSONObject(i) ?: continue
          val lat = obj.optDouble("latitude", Double.NaN)
          val lon = obj.optDouble("longitude", Double.NaN)
          val acc = obj.optDouble("accuracyMeters", Double.NaN)
          val recordedAt = obj.optString("recordedAtIso", "").trim()
          if (recordedAt.isNotEmpty() && LocationCadencePolicy.isValidCoordinateSample(lat, lon, acc)) {
            result.add(PendingLocationPoint(lat, lon, acc, recordedAt))
          }
        }
        result
      } catch (_: JSONException) {
        emptyList()
      }
    }
  }

  fun saveQueue(context: Context, points: List<PendingLocationPoint>) {
    synchronized(lock) {
      if (points.isEmpty()) {
        SecureSyncVault.deleteFile(context, QUEUE_FILE)
        return
      }
      val arr = JSONArray()
      for (point in points) {
        arr.put(
          JSONObject()
            .put("latitude", point.latitude)
            .put("longitude", point.longitude)
            .put("accuracyMeters", point.accuracyMeters)
            .put("recordedAtIso", point.recordedAtIso),
        )
      }
      SecureSyncVault.writeEncryptedUtf8(context, QUEUE_FILE, arr.toString())
    }
  }

  fun enqueuePoint(context: Context, point: PendingLocationPoint) {
    synchronized(lock) {
      val next = LocationCadencePolicy.upsertAndBoundQueue(loadQueue(context), point)
      saveQueue(context, next)
    }
  }

  fun clearQueue(context: Context) {
    synchronized(lock) {
      SecureSyncVault.deleteFile(context, QUEUE_FILE)
    }
  }

  fun loadMetadata(context: Context): LocationServiceMetaSnapshot {
    synchronized(lock) {
      val raw = SecureSyncVault.readDecryptedUtf8(context, META_FILE)
        ?: return LocationServiceMetaSnapshot(
          serviceRunning = false,
          intervalMinutes = LocationCadencePolicy.DEFAULT_INTERVAL_MINUTES,
          lastRecordedAt = null,
          lastUploadedAt = null,
          lastError = null,
        )

      return try {
        val obj = JSONObject(raw)
        LocationServiceMetaSnapshot(
          serviceRunning = obj.optBoolean("serviceRunning", false),
          intervalMinutes =
            LocationCadencePolicy.clampIntervalMinutes(
              obj.optInt("intervalMinutes", LocationCadencePolicy.DEFAULT_INTERVAL_MINUTES),
            ),
          lastRecordedAt =
            if (obj.isNull("lastRecordedAt")) null else obj.optString("lastRecordedAt", null),
          lastUploadedAt =
            if (obj.isNull("lastUploadedAt")) null else obj.optString("lastUploadedAt", null),
          lastError = if (obj.isNull("lastError")) null else obj.optString("lastError", null),
        )
      } catch (_: JSONException) {
        LocationServiceMetaSnapshot(
          serviceRunning = false,
          intervalMinutes = LocationCadencePolicy.DEFAULT_INTERVAL_MINUTES,
          lastRecordedAt = null,
          lastUploadedAt = null,
          lastError = null,
        )
      }
    }
  }

  fun saveMetadata(context: Context, snapshot: LocationServiceMetaSnapshot) {
    synchronized(lock) {
      val json =
        JSONObject()
          .put("serviceRunning", snapshot.serviceRunning)
          .put("intervalMinutes", snapshot.intervalMinutes)
          .put("lastRecordedAt", snapshot.lastRecordedAt)
          .put("lastUploadedAt", snapshot.lastUploadedAt)
          .put("lastError", snapshot.lastError)
      SecureSyncVault.writeEncryptedUtf8(context, META_FILE, json.toString())
    }
  }

  fun clearAll(context: Context) {
    synchronized(lock) {
      SecureSyncVault.deleteFile(context, QUEUE_FILE)
      SecureSyncVault.deleteFile(context, META_FILE)
    }
  }
}
