package com.togethertrack.mobile.location

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.togethertrack.mobile.sync.UsageSyncRunner
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore
import com.togethertrack.mobile.usagestats.UsageTimeUtils
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Visible foreground-service location sharer compliant with Android 14-16 FGS rules.
 * Displays an ongoing notification with an explicit Stop action and halts immediately
 * when user toggles off, pauses sharing, revokes OS permission, or taps Stop.
 */
class LocationForegroundService : Service() {

  private lateinit var fusedClient: FusedLocationProviderClient
  private lateinit var uploadExecutor: ExecutorService
  private lateinit var locationCallback: LocationCallback
  private var currentIntervalMinutes: Int = LocationCadencePolicy.DEFAULT_INTERVAL_MINUTES

  override fun onCreate() {
    super.onCreate()
    fusedClient = LocationServices.getFusedLocationProviderClient(this)
    uploadExecutor = Executors.newSingleThreadExecutor()

    locationCallback =
      object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
          val consent = ConsentPreferencesStore.load(applicationContext)
          if (
            consent.disclosureAcceptedAt == null ||
              !consent.locationSharingEnabled ||
              consent.sharingPaused ||
              !hasForegroundLocationPermission(applicationContext)
          ) {
            stopSharingService(disableConsentFlag = false)
            return
          }

          val location = result.lastLocation ?: return
          if (
            !LocationCadencePolicy.isValidCoordinateSample(
              location.latitude,
              location.longitude,
              location.accuracy.toDouble(),
            )
          ) {
            return
          }

          val recordedIso = UsageTimeUtils.formatUtcIso(location.time)
          val point =
            PendingLocationPoint(
              latitude = location.latitude,
              longitude = location.longitude,
              accuracyMeters = location.accuracy.toDouble(),
              recordedAtIso = recordedIso,
            )

          uploadExecutor.execute {
            LocationVaultStore.enqueuePoint(applicationContext, point)
            val prevMeta = LocationVaultStore.loadMetadata(applicationContext)
            LocationVaultStore.saveMetadata(
              applicationContext,
              prevMeta.copy(lastRecordedAt = recordedIso, serviceRunning = true),
            )
            LocationApiUploader.flushQueue(applicationContext)
            if (consent.usageSharingEnabled && ConsentPreferencesStore.isAutoSyncEnabled(applicationContext)) {
              UsageSyncRunner.runSyncPass(applicationContext)
            }
          }
        }
      }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP_SHARING) {
      val disableConsent = intent.getBooleanExtra(EXTRA_DISABLE_CONSENT, false)
      stopSharingService(disableConsentFlag = disableConsent)
      return START_NOT_STICKY
    }

    val consent = ConsentPreferencesStore.load(this)
    if (
      consent.disclosureAcceptedAt == null ||
        !consent.locationSharingEnabled ||
        consent.sharingPaused ||
        !hasForegroundLocationPermission(this)
    ) {
      stopSharingService(disableConsentFlag = false)
      return START_NOT_STICKY
    }

    val requestedInterval =
      intent?.getIntExtra(EXTRA_INTERVAL_MINUTES, LocationCadencePolicy.DEFAULT_INTERVAL_MINUTES)
    currentIntervalMinutes = LocationCadencePolicy.clampIntervalMinutes(requestedInterval)

    val notification = buildNotification(currentIntervalMinutes)
    val foregroundServiceType =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
      } else {
        0
      }

    ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, foregroundServiceType)

    val prevMeta = LocationVaultStore.loadMetadata(this)
    LocationVaultStore.saveMetadata(
      this,
      prevMeta.copy(
        serviceRunning = true,
        intervalMinutes = currentIntervalMinutes,
        lastError = null,
      ),
    )

    beginConservativeUpdates(currentIntervalMinutes)
    return START_NOT_STICKY
  }

  private fun beginConservativeUpdates(intervalMinutes: Int) {
    val intervalMs = intervalMinutes * 60_000L
    val minUpdateIntervalMs = minOf(intervalMs, 10L * 60_000L)

    val request =
      LocationRequest.Builder(Priority.PRIORITY_BALANCED_POWER_ACCURACY, intervalMs)
        .setMinUpdateIntervalMillis(minUpdateIntervalMs)
        .setMaxUpdateDelayMillis(intervalMs)
        .build()

    try {
      fusedClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
    } catch (_: SecurityException) {
      stopSharingService(disableConsentFlag = false)
    }
  }

  private fun stopSharingService(disableConsentFlag: Boolean) {
    try {
      fusedClient.removeLocationUpdates(locationCallback)
    } catch (_: RuntimeException) {
      // Safe cleanup if client never started updates.
    }

    if (disableConsentFlag) {
      val current = ConsentPreferencesStore.load(this)
      ConsentPreferencesStore.save(
        context = this,
        disclosureAcceptedAt = current.disclosureAcceptedAt,
        usageSharingEnabled = current.usageSharingEnabled,
        locationSharingEnabled = false,
        sharingPaused = current.sharingPaused,
        updatedAt = UsageTimeUtils.formatUtcIso(),
      )
    }

    LocationVaultStore.clearQueue(this)
    val prevMeta = LocationVaultStore.loadMetadata(this)
    LocationVaultStore.saveMetadata(this, prevMeta.copy(serviceRunning = false))

    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun buildNotification(intervalMinutes: Int): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel =
        NotificationChannel(
          CHANNEL_ID,
          "TogetherTrack Location Sharing",
          NotificationManager.IMPORTANCE_LOW,
        ).apply {
          description = "Shows when TogetherTrack is actively sharing conservative location updates."
        }
      getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
    }

    val stopIntent =
      Intent(this, LocationForegroundService::class.java).apply {
        action = ACTION_STOP_SHARING
        putExtra(EXTRA_DISABLE_CONSENT, true)
      }
    val stopPendingIntent =
      PendingIntent.getService(
        this,
        0,
        stopIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("TogetherTrack is sharing location")
      .setContentText("Updating every $intervalMinutes minutes with your consent")
      .setSmallIcon(android.R.drawable.ic_menu_mylocation)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .addAction(0, "Stop sharing", stopPendingIntent)
      .build()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    try {
      fusedClient.removeLocationUpdates(locationCallback)
    } catch (_: RuntimeException) {
      // Safe cleanup.
    }
    val prevMeta = LocationVaultStore.loadMetadata(this)
    LocationVaultStore.saveMetadata(this, prevMeta.copy(serviceRunning = false))
    uploadExecutor.shutdownNow()
    super.onDestroy()
  }

  companion object {
    const val CHANNEL_ID = "togethertrack_location_channel"
    const val NOTIFICATION_ID = 4102
    const val ACTION_STOP_SHARING = "com.togethertrack.mobile.action.STOP_LOCATION_SHARING"
    const val EXTRA_INTERVAL_MINUTES = "interval_minutes"
    const val EXTRA_DISABLE_CONSENT = "disable_consent"

    fun hasForegroundLocationPermission(context: Context): Boolean {
      val fine =
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
          PackageManager.PERMISSION_GRANTED
      val coarse =
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
          PackageManager.PERMISSION_GRANTED
      return fine || coarse
    }
  }
}
