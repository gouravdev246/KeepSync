package com.togethertrack.mobile.sync

import android.content.Context
import com.togethertrack.mobile.usagestats.UsageTimeUtils
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

sealed class UploadAttemptOutcome {
  data class Success(val uploadedAtIso: String) : UploadAttemptOutcome()
  data class RetryableFailure(val reason: String) : UploadAttemptOutcome()
  data class UnauthorizedStop(val clearCredentials: Boolean, val reason: String) :
    UploadAttemptOutcome()
}

object UsageApiUploader {

  private const val CONNECT_TIMEOUT_MS = 15_000
  private const val READ_TIMEOUT_MS = 15_000
  private val LOCAL_DEV_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")

  internal fun openValidatedJsonPostConnection(
    targetUrl: String,
    accessToken: String? = null,
  ): HttpURLConnection {
    val url = URL(targetUrl)
    val protocol = url.protocol.lowercase()
    val host = url.host.lowercase()
    val isLocalDev = protocol == "http" && host in LOCAL_DEV_HOSTS
    if (protocol != "https" && !isLocalDev) {
      throw IOException("HTTPS is required for non-local TogetherTrack API communication.")
    }

    val conn =
      (url.openConnection() as? HttpURLConnection)
        ?: throw IOException("Unsupported URL scheme for TogetherTrack upload.")
    conn.requestMethod = "POST"
    conn.connectTimeout = CONNECT_TIMEOUT_MS
    conn.readTimeout = READ_TIMEOUT_MS
    conn.doOutput = true
    conn.useCaches = false
    conn.setRequestProperty("Content-Type", "application/json")
    conn.setRequestProperty("Accept", "application/json")
    if (!accessToken.isNullOrBlank()) {
      conn.setRequestProperty("Authorization", "Bearer $accessToken")
    }
    return conn
  }

  fun uploadWithRefresh(
    context: Context,
    credentials: SyncSessionCredentials,
    record: PendingUsageRecord,
  ): UploadAttemptOutcome {
    val firstAttempt = sendUploadRequest(credentials, record)
    if (firstAttempt != 401) {
      return classifyStatusCode(firstAttempt)
    }

    val rotated = refreshAccessToken(credentials)
      ?: return UploadAttemptOutcome.UnauthorizedStop(
        clearCredentials = true,
        reason = "Session expired or refresh token revoked. Sign in again to resume sharing.",
      )

    UsageSyncVaultStore.saveCredentials(context, rotated)
    val retryStatus = sendUploadRequest(rotated, record)
    if (retryStatus == 401) {
      return UploadAttemptOutcome.UnauthorizedStop(
        clearCredentials = true,
        reason = "Authorization failed after token refresh. Sign in again to resume sharing.",
      )
    }

    return classifyStatusCode(retryStatus)
  }

  private fun classifyStatusCode(statusCode: Int): UploadAttemptOutcome {
    return when {
      statusCode in 200..299 -> UploadAttemptOutcome.Success(UsageTimeUtils.formatUtcIso())
      statusCode == 403 ->
        UploadAttemptOutcome.UnauthorizedStop(
          clearCredentials = false,
          reason = "Usage sharing is paused or not enabled for this device.",
        )
      statusCode == 404 ->
        UploadAttemptOutcome.UnauthorizedStop(
          clearCredentials = true,
          reason = "This device is no longer linked.",
        )
      statusCode == 400 ->
        UploadAttemptOutcome.UnauthorizedStop(
          clearCredentials = false,
          reason = "Server rejected usage summary format.",
        )
      else ->
        UploadAttemptOutcome.RetryableFailure("Upload temporarily failed (status $statusCode).")
    }
  }

  private fun sendUploadRequest(
    credentials: SyncSessionCredentials,
    record: PendingUsageRecord,
  ): Int {
    val body = JSONObject().apply {
      put("localDate", record.localDate)
      put("timezone", record.timezone)
      put("totalForegroundMinutes", record.totalForegroundMinutes)
      put(
        "apps",
        JSONArray().apply {
          for (app in record.apps) {
            put(
              JSONObject()
                .put("packageName", app.packageName)
                .put("displayName", app.displayName)
                .put("foregroundMinutes", app.foregroundMinutes),
            )
          }
        },
      )
      put("collectedAt", record.collectedAtIso)
    }

    val conn =
      openValidatedJsonPostConnection(
        "${credentials.apiBaseUrl}/devices/${record.deviceId}/usage-daily",
        credentials.accessToken,
      )

    return try {
      conn.outputStream.use { os ->
        os.write(body.toString().toByteArray(Charsets.UTF_8))
      }
      conn.responseCode
    } finally {
      conn.disconnect()
    }
  }

  internal fun refreshAccessToken(credentials: SyncSessionCredentials): SyncSessionCredentials? {
    val conn =
      try {
        openValidatedJsonPostConnection("${credentials.apiBaseUrl}/auth/refresh")
      } catch (_: Exception) {
        return null
      }

    return try {
      val body = JSONObject().put("refreshToken", credentials.refreshToken)
      conn.outputStream.use { os ->
        os.write(body.toString().toByteArray(Charsets.UTF_8))
      }

      if (conn.responseCode !in 200..299) {
        return null
      }

      val responseText = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
      val envelope = JSONObject(responseText)
      val tokens = envelope.optJSONObject("data")?.optJSONObject("tokens") ?: return null
      val newAccess = tokens.optString("accessToken", "").trim()
      val newRefresh = tokens.optString("refreshToken", "").trim()
      if (newAccess.isEmpty() || newRefresh.isEmpty()) {
        null
      } else {
        credentials.copy(accessToken = newAccess, refreshToken = newRefresh)
      }
    } catch (_: Exception) {
      null
    } finally {
      conn.disconnect()
    }
  }
}
