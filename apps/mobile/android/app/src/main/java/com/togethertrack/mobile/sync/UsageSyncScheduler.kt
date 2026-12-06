package com.togethertrack.mobile.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

object UsageSyncScheduler {

  private const val PERIODIC_WORK_NAME = "togethertrack_usage_periodic_sync"
  private const val IMMEDIATE_WORK_NAME = "togethertrack_usage_immediate_sync"

  private fun connectedNetworkConstraints(): Constraints =
    Constraints.Builder()
      .setRequiredNetworkType(NetworkType.CONNECTED)
      .build()

  fun schedulePeriodicSync(context: Context) {
    val request =
      PeriodicWorkRequestBuilder<UsageSyncWorker>(15L, TimeUnit.MINUTES)
        .setConstraints(connectedNetworkConstraints())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30L, TimeUnit.SECONDS)
        .build()

    WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
      PERIODIC_WORK_NAME,
      ExistingPeriodicWorkPolicy.KEEP,
      request,
    )

    val meta = UsageSyncVaultStore.loadMetadata(context)
    UsageSyncVaultStore.saveMetadata(context, meta.copy(periodicScheduled = true))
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
  }
}
