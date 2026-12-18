package com.togethertrack.mobile.sync

import android.content.Context
import com.togethertrack.mobile.usagestats.UsageAppTotal
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

data class SyncSessionCredentials(
  val apiBaseUrl: String,
  val deviceId: String,
  val accessToken: String,
  val refreshToken: String,
)

data class SyncMetadataSnapshot(
  val periodicScheduled: Boolean,
  val lastSuccessfulSyncAt: String?,
  val lastSyncAttemptAt: String?,
  val lastSyncError: String?,
)

object UsageSyncVaultStore {

  private const val CREDS_FILE = "togethertrack_sync_creds.enc"
  private const val AUTH_FILE = "togethertrack_auth_session.enc"
  private const val QUEUE_FILE = "togethertrack_usage_queue.enc"
  private const val META_FILE = "togethertrack_sync_meta.enc"

  private val storeLock = Any()

  fun saveCredentials(context: Context, credentials: SyncSessionCredentials) {
    synchronized(storeLock) {
      val trimmedUrl = credentials.apiBaseUrl.trimEnd('/')
      val json =
        JSONObject()
          .put("apiBaseUrl", trimmedUrl)
          .put("deviceId", credentials.deviceId)
          .put("accessToken", credentials.accessToken)
          .put("refreshToken", credentials.refreshToken)
      val payload = json.toString()
      SecureSyncVault.writeEncryptedUtf8(context, AUTH_FILE, payload)
      if (credentials.deviceId.isNotBlank()) {
        SecureSyncVault.writeEncryptedUtf8(context, CREDS_FILE, payload)
      }
    }
  }

  fun saveAccountSession(context: Context, session: SyncSessionCredentials) {
    synchronized(storeLock) {
      val trimmedUrl = session.apiBaseUrl.trimEnd('/')
      val json =
        JSONObject()
          .put("apiBaseUrl", trimmedUrl)
          .put("deviceId", session.deviceId.trim())
          .put("accessToken", session.accessToken)
          .put("refreshToken", session.refreshToken)
      val payload = json.toString()
      SecureSyncVault.writeEncryptedUtf8(context, AUTH_FILE, payload)
      // Keep active sync credentials updated when sync is already armed for a device.
      if (session.deviceId.isNotBlank() && loadCredentials(context) != null) {
        SecureSyncVault.writeEncryptedUtf8(context, CREDS_FILE, payload)
      }
    }
  }

  fun loadAccountSession(context: Context): SyncSessionCredentials? {
    synchronized(storeLock) {
      val active = loadCredentials(context)
      if (active != null) {
        return active
      }
      val raw = SecureSyncVault.readDecryptedUtf8(context, AUTH_FILE) ?: return null
      return try {
        val obj = JSONObject(raw)
        val apiBaseUrl = obj.optString("apiBaseUrl", "").trim()
        val deviceId = obj.optString("deviceId", "").trim()
        val accessToken = obj.optString("accessToken", "").trim()
        val refreshToken = obj.optString("refreshToken", "").trim()
        if (apiBaseUrl.isEmpty() || accessToken.isEmpty() || refreshToken.isEmpty()) {
          null
        } else {
          SyncSessionCredentials(apiBaseUrl, deviceId, accessToken, refreshToken)
        }
      } catch (_: JSONException) {
        null
      }
    }
  }

  fun loadCredentials(context: Context): SyncSessionCredentials? {
    synchronized(storeLock) {
      val raw = SecureSyncVault.readDecryptedUtf8(context, CREDS_FILE) ?: return null
      return try {
        val obj = JSONObject(raw)
        val apiBaseUrl = obj.optString("apiBaseUrl", "").trim()
        val deviceId = obj.optString("deviceId", "").trim()
        val accessToken = obj.optString("accessToken", "").trim()
        val refreshToken = obj.optString("refreshToken", "").trim()
        if (apiBaseUrl.isEmpty() || deviceId.isEmpty() || accessToken.isEmpty() || refreshToken.isEmpty()) {
          null
        } else {
          SyncSessionCredentials(apiBaseUrl, deviceId, accessToken, refreshToken)
        }
      } catch (_: JSONException) {
        null
      }
    }
  }

  fun loadQueue(context: Context): List<PendingUsageRecord> {
    synchronized(storeLock) {
      val raw = SecureSyncVault.readDecryptedUtf8(context, QUEUE_FILE) ?: return emptyList()
      return try {
        val array = JSONArray(raw)
        val result = ArrayList<PendingUsageRecord>(array.length())
        for (i in 0 until array.length()) {
          val item = array.optJSONObject(i) ?: continue
          val appsJson = item.optJSONArray("apps") ?: JSONArray()
          val apps = ArrayList<UsageAppTotal>(appsJson.length())
          for (j in 0 until appsJson.length()) {
            val appObj = appsJson.optJSONObject(j) ?: continue
            apps.add(
              UsageAppTotal(
                packageName = appObj.getString("packageName"),
                displayName = appObj.getString("displayName"),
                foregroundDurationMs = appObj.optLong("foregroundDurationMs", 0L),
                foregroundMinutes = appObj.getInt("foregroundMinutes"),
              ),
            )
          }

          result.add(
            PendingUsageRecord(
              deviceId = item.getString("deviceId"),
              localDate = item.getString("localDate"),
              timezone = item.getString("timezone"),
              totalForegroundMinutes = item.getInt("totalForegroundMinutes"),
              apps = apps,
              collectedAtIso = item.getString("collectedAtIso"),
              attempts = item.optInt("attempts", 0),
              nextAttemptAtMs = item.optLong("nextAttemptAtMs", 0L),
              lastError = if (item.isNull("lastError")) null else item.optString("lastError", null),
            ),
          )
        }
        result
      } catch (_: JSONException) {
        emptyList()
      }
    }
  }

  fun saveQueue(context: Context, items: List<PendingUsageRecord>) {
    synchronized(storeLock) {
      if (items.isEmpty()) {
        SecureSyncVault.deleteFile(context, QUEUE_FILE)
        return
      }
      val array = JSONArray()
      for (item in items) {
        val appsArray = JSONArray()
        for (app in item.apps) {
          appsArray.put(
            JSONObject()
              .put("packageName", app.packageName)
              .put("displayName", app.displayName)
              .put("foregroundDurationMs", app.foregroundDurationMs)
              .put("foregroundMinutes", app.foregroundMinutes),
          )
        }
        array.put(
          JSONObject()
            .put("deviceId", item.deviceId)
            .put("localDate", item.localDate)
            .put("timezone", item.timezone)
            .put("totalForegroundMinutes", item.totalForegroundMinutes)
            .put("apps", appsArray)
            .put("collectedAtIso", item.collectedAtIso)
            .put("attempts", item.attempts)
            .put("nextAttemptAtMs", item.nextAttemptAtMs)
            .put("lastError", item.lastError),
        )
      }
      SecureSyncVault.writeEncryptedUtf8(context, QUEUE_FILE, array.toString())
    }
  }

  fun enqueueDailySummary(context: Context, candidate: PendingUsageRecord) {
    synchronized(storeLock) {
      val current = loadQueue(context)
      val next = SyncQueueLogic.upsertAndDeduplicate(current, candidate)
      saveQueue(context, next)
    }
  }

  fun loadMetadata(context: Context): SyncMetadataSnapshot {
    synchronized(storeLock) {
      val raw = SecureSyncVault.readDecryptedUtf8(context, META_FILE)
        ?: return SyncMetadataSnapshot(
          periodicScheduled = false,
          lastSuccessfulSyncAt = null,
          lastSyncAttemptAt = null,
          lastSyncError = null,
        )

      return try {
        val obj = JSONObject(raw)
        SyncMetadataSnapshot(
          periodicScheduled = obj.optBoolean("periodicScheduled", false),
          lastSuccessfulSyncAt =
            if (obj.isNull("lastSuccessfulSyncAt")) null
            else obj.optString("lastSuccessfulSyncAt", null),
          lastSyncAttemptAt =
            if (obj.isNull("lastSyncAttemptAt")) null
            else obj.optString("lastSyncAttemptAt", null),
          lastSyncError =
            if (obj.isNull("lastSyncError")) null else obj.optString("lastSyncError", null),
        )
      } catch (_: JSONException) {
        SyncMetadataSnapshot(false, null, null, null)
      }
    }
  }

  fun saveMetadata(context: Context, snapshot: SyncMetadataSnapshot) {
    synchronized(storeLock) {
      val json =
        JSONObject()
          .put("periodicScheduled", snapshot.periodicScheduled)
          .put("lastSuccessfulSyncAt", snapshot.lastSuccessfulSyncAt)
          .put("lastSyncAttemptAt", snapshot.lastSyncAttemptAt)
          .put("lastSyncError", snapshot.lastSyncError)
      SecureSyncVault.writeEncryptedUtf8(context, META_FILE, json.toString())
    }
  }

  fun clearAll(context: Context) {
    synchronized(storeLock) {
      SecureSyncVault.deleteFile(context, CREDS_FILE)
      SecureSyncVault.deleteFile(context, QUEUE_FILE)
      SecureSyncVault.deleteFile(context, META_FILE)
    }
  }

  fun clearAllIncludingAccount(context: Context) {
    synchronized(storeLock) {
      SecureSyncVault.deleteFile(context, AUTH_FILE)
      SecureSyncVault.deleteFile(context, CREDS_FILE)
      SecureSyncVault.deleteFile(context, QUEUE_FILE)
      SecureSyncVault.deleteFile(context, META_FILE)
    }
  }
}
