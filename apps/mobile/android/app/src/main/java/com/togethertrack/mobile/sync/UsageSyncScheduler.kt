package com.togethertrack.mobile.sync

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore
import java.util.concurrent.TimeUnit

object UsageSyncScheduler {

  const val AUTO_SYNC_INTERVAL_MINUTES = 15L
  private const val AUTO_SYNC_INTERVAL_MS = AUTO_SYNC_INTERVAL_MINUTES * 60_000L
  private const val AUTO_SYNC_ALARM_REQUEST_CODE = 4015
  private const val PERIODIC_WORK_NAME = "togethertrack_usage_periodic_sync"
  private const val IMMEDIATE_WORK_NAME = "togethertrack_usage_immediate_sync"

  private fun connectedNetworkConstraints(): Constraints =
    Constraints.Builder()
      .setRequiredNetworkType(NetworkType.CONNECTED)
      .build()

  private fun buildAlarmPendingIntent(context: Context): PendingIntent {
    val appContext = context.applicationContext
    val intent =
      Intent(appContext, AutoSyncAlarmReceiver::class.java).apply {
        action = AutoSyncAlarmReceiver.ACTION_AUTO_SYNC_ALARM
      }
    val flags =
      PendingIntent.FLAG_UPDATE_CURRENT or
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
    return PendingIntent.getBroadcast(appContext, AUTO_SYNC_ALARM_REQUEST_CODE, intent, flags)
  }

  fun schedulePeriodicSync(context: Context) {
    if (!ConsentPreferencesStore.isAutoSyncEnabled(context)) {
      cancelAllSyncWork(context)
      return
    }

    val request =
      PeriodicWorkRequestBuilder<UsageSyncWorker>(AUTO_SYNC_INTERVAL_MINUTES, TimeUnit.MINUTES)
        .setConstraints(connectedNetworkConstraints())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30L, TimeUnit.SECONDS)
        .build()

    WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
      PERIODIC_WORK_NAME,
      ExistingPeriodicWorkPolicy.UPDATE,
      request,
    )

    scheduleAutoSyncAlarm(context)

    val meta = UsageSyncVaultStore.loadMetadata(context)
    UsageSyncVaultStore.saveMetadata(context, meta.copy(periodicScheduled = true))
  }

  fun scheduleAutoSyncAlarm(context: Context) {
    val alarmManager =
      context.applicationContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val triggerAtMs = System.currentTimeMillis() + AUTO_SYNC_INTERVAL_MS
    val pendingIntent = buildAlarmPendingIntent(context)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent)
    } else {
      alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent)
    }
  }

  fun cancelAutoSyncAlarm(context: Context) {
    val alarmManager =
      context.applicationContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    alarmManager.cancel(buildAlarmPendingIntent(context))
  }

  fun enqueueOpportunisticSync(context: Context) {
    val request =
      OneTimeWorkRequestBuilder<UsageSyncWorker>()
        .setConstraints(connectedNetworkConstraints())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30L, TimeUnit.SECONDS)
        .build()

    WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
      IMMEDIATE_WORK_NAME,
      ExistingWorkPolicy.REPLACE,
      request,
    )
  }

  fun cancelAllSyncWork(context: Context) {
    val wm = WorkManager.getInstance(context.applicationContext)
    wm.cancelUniqueWork(PERIODIC_WORK_NAME)
    wm.cancelUniqueWork(IMMEDIATE_WORK_NAME)
    cancelAutoSyncAlarm(context)
    val meta = UsageSyncVaultStore.loadMetadata(context)
    if (meta.periodicScheduled) {
      UsageSyncVaultStore.saveMetadata(context, meta.copy(periodicScheduled = false))
    }
  }
}
