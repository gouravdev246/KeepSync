package com.togethertrack.mobile.location

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import com.togethertrack.mobile.specs.NativeLocationSharingSpec
import com.togethertrack.mobile.sync.SyncSessionCredentials
import com.togethertrack.mobile.sync.UsageSyncVaultStore
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore
import com.togethertrack.mobile.usagestats.UsageTimeUtils
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

@ReactModule(name = TogetherTrackLocationModule.NAME)
class TogetherTrackLocationModule(reactContext: ReactApplicationContext) :
  NativeLocationSharingSpec(reactContext), PermissionListener {

  private val executor: ExecutorService = Executors.newSingleThreadExecutor()
  private var pendingPermissionPromise: Promise? = null

  override fun getName(): String = NAME

  override fun invalidate() {
    super.invalidate()
    pendingPermissionPromise = null
    executor.shutdownNow()
  }

  override fun getLocationPermissionStatus(promise: Promise) {
    promise.resolve(buildPermissionMap())
  }

  override fun explainAndRequestForegroundPermission(promise: Promise) {
    val context = reactApplicationContext
    val consent = ConsentPreferencesStore.load(context)
    if (consent.disclosureAcceptedAt == null) {
      promise.reject(
        "DISCLOSURE_REQUIRED",
        "Accept the Prominent Disclosure before requesting Android location permission.",
      )
      return
    }

    val activity = reactApplicationContext.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      promise.resolve(buildPermissionMap())
      return
    }

    val permissionsToRequest = buildList {
      add(Manifest.permission.ACCESS_FINE_LOCATION)
      add(Manifest.permission.ACCESS_COARSE_LOCATION)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        add(Manifest.permission.POST_NOTIFICATIONS)
      }
    }

    pendingPermissionPromise = promise
    activity.requestPermissions(permissionsToRequest.toTypedArray(), LOCATION_REQUEST_CODE, this)
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<String>,
    grantResults: IntArray,
  ): Boolean {
    if (requestCode != LOCATION_REQUEST_CODE) {
      return false
    }

    val promise = pendingPermissionPromise
    pendingPermissionPromise = null
    promise?.resolve(buildPermissionMap())
    return true
  }

  override fun openAppLocationSettings(promise: Promise) {
    val context = reactApplicationContext
    val intent =
      Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = Uri.fromParts("package", context.packageName, null)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }

    val result =
      Arguments.createMap().apply {
        try {
          context.startActivity(intent)
          putBoolean("opened", true)
          putString(
            "message",
            "Opened Android App Settings for TogetherTrack. Enable Location permission there and return.",
          )
        } catch (_: ActivityNotFoundException) {
          putBoolean("opened", false)
          putString("message", "Unable to open Android App Settings on this device.")
        } catch (_: SecurityException) {
          putBoolean("opened", false)
          putString("message", "Unable to launch Android App Settings.")
        }
      }
    promise.resolve(result)
  }

  override fun startLocationSharing(
    apiBaseUrl: String,
    deviceId: String,
    accessToken: String,
    refreshToken: String,
    intervalMinutes: Double,
    promise: Promise,
  ) {
    val context = reactApplicationContext
    val consent = ConsentPreferencesStore.load(context)
    if (
      consent.disclosureAcceptedAt == null ||
        !consent.locationSharingEnabled ||
        consent.sharingPaused
    ) {
      promise.reject(
        "CONSENT_REQUIRED",
        "Enable optional location sharing after accepting the disclosure before starting service.",
      )
      return
    }

    if (!LocationForegroundService.hasForegroundLocationPermission(context)) {
      promise.reject(
        "PERMISSION_REQUIRED",
        "Android foreground location permission must be granted before starting location sharing.",
      )
      return
    }

    val clampedInterval =
      LocationCadencePolicy.clampIntervalMinutes(intervalMinutes.toInt())

    executor.execute {
      try {
        UsageSyncVaultStore.saveCredentials(
          context,
          SyncSessionCredentials(apiBaseUrl, deviceId, accessToken, refreshToken),
        )
        val serviceIntent =
          Intent(context, LocationForegroundService::class.java).apply {
            putExtra(LocationForegroundService.EXTRA_INTERVAL_MINUTES, clampedInterval)
          }
        ContextCompat.startForegroundService(context, serviceIntent)
        val meta = LocationVaultStore.loadMetadata(context)
        LocationVaultStore.saveMetadata(
          context,
          meta.copy(serviceRunning = true, intervalMinutes = clampedInterval, lastError = null),
        )
        promise.resolve(buildServiceStatusMap())
      } catch (_: RuntimeException) {
        promise.reject("LOCATION_START_FAILED", "Could not start location foreground service.")
      }
    }
  }

  override fun stopLocationSharing(promise: Promise) {
    val context = reactApplicationContext
    executor.execute {
      val stopIntent =
        Intent(context, LocationForegroundService::class.java).apply {
          action = LocationForegroundService.ACTION_STOP_SHARING
          putExtra(LocationForegroundService.EXTRA_DISABLE_CONSENT, false)
        }
      try {
        context.stopService(stopIntent)
      } catch (_: RuntimeException) {
        // Ignore if not running.
      }
      LocationVaultStore.clearQueue(context)
      val prevMeta = LocationVaultStore.loadMetadata(context)
      LocationVaultStore.saveMetadata(context, prevMeta.copy(serviceRunning = false))
      promise.resolve(buildServiceStatusMap())
    }
  }

  override fun getLocationSharingStatus(promise: Promise) {
    executor.execute {
      promise.resolve(buildServiceStatusMap())
    }
  }

  override fun flushPendingLocationPoints(promise: Promise) {
    executor.execute {
      LocationApiUploader.flushQueue(reactApplicationContext)
      promise.resolve(buildServiceStatusMap())
    }
  }

  private fun buildPermissionMap(): WritableMap {
    val context = reactApplicationContext
    val fineGranted =
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED
    val coarseGranted =
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED
    val foregroundGranted = fineGranted || coarseGranted
    val coarseOnly = !fineGranted && coarseGranted

    val notificationGranted =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
          PackageManager.PERMISSION_GRANTED
      } else {
        true
      }

    val state =
      when {
        fineGranted -> "granted_fine"
        coarseGranted -> "granted_coarse"
        else -> "denied"
      }

    val reason =
      when {
        fineGranted -> "Precise foreground location is granted."
        coarseGranted -> "Approximate foreground location is granted."
        else -> "Foreground location permission is denied. Grant permission only if you wish to share location."
      }

    val meta = LocationVaultStore.loadMetadata(context)

    return Arguments.createMap().apply {
      putString("state", state)
      putBoolean("foregroundGranted", foregroundGranted)
      putBoolean("coarseOnly", coarseOnly)
      putBoolean("notificationGranted", notificationGranted)
      putBoolean("canOpenSettings", true)
      putBoolean("canPrompt", reactApplicationContext.currentActivity != null)
      putBoolean("serviceRunning", meta.serviceRunning)
      putString("checkedAtIso", UsageTimeUtils.formatUtcIso())
      putInt("androidSdkInt", Build.VERSION.SDK_INT)
      putString("reason", reason)
    }
  }

  private fun buildServiceStatusMap(): WritableMap {
    val context = reactApplicationContext
    val meta = LocationVaultStore.loadMetadata(context)
    val queue = LocationVaultStore.loadQueue(context)

    return Arguments.createMap().apply {
      putBoolean("serviceRunning", meta.serviceRunning)
      putInt("intervalMinutes", meta.intervalMinutes)
      putInt("pendingCount", queue.size)
      if (meta.lastRecordedAt != null) {
        putString("lastRecordedAt", meta.lastRecordedAt)
      } else {
        putNull("lastRecordedAt")
      }
      if (meta.lastUploadedAt != null) {
        putString("lastUploadedAt", meta.lastUploadedAt)
      } else {
        putNull("lastUploadedAt")
      }
      if (meta.lastError != null) {
        putString("lastError", meta.lastError)
      } else {
        putNull("lastError")
      }
    }
  }

  companion object {
    const val NAME = NativeLocationSharingSpec.NAME
    private const val LOCATION_REQUEST_CODE = 4401
  }
}
