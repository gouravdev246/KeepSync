package com.togethertrack.mobile.sync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore

/**
 * Triggers every 15 minutes via AlarmManager (Doze-aware setAndAllowWhileIdle) while auto-sync
 * and owner sharing consent remain active, enqueuing immediate WorkManager sync and scheduling the
 * next 15-minute alarm.
 */
class AutoSyncAlarmReceiver : BroadcastReceiver() {

  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != ACTION_AUTO_SYNC_ALARM) {
      return
    }

    val consent = ConsentPreferencesStore.load(context)
    val autoSyncEnabled = ConsentPreferencesStore.isAutoSyncEnabled(context)
    val creds = UsageSyncVaultStore.loadCredentials(context)

    if (
      !autoSyncEnabled ||
        creds == null ||
        consent.disclosureAcceptedAt == null ||
        consent.sharingPaused ||
        (!consent.usageSharingEnabled && !consent.locationSharingEnabled)
    ) {
      UsageSyncScheduler.cancelAutoSyncAlarm(context)
      return
    }

    UsageSyncScheduler.scheduleAutoSyncAlarm(context)
    UsageSyncScheduler.enqueueOpportunisticSync(context)
  }

  companion object {
    const val ACTION_AUTO_SYNC_ALARM = "com.togethertrack.mobile.action.AUTO_SYNC_ALARM"
  }
}
