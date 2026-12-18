package com.togethertrack.mobile.sync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.togethertrack.mobile.usagestats.ConsentPreferencesStore

/**
 * Re-arms the 15-minute WorkManager and AlarmManager sync schedule after device reboot or app
 * update when owner consent, auto-sync, and stored credentials are already present.
 */
class AutoSyncBootReceiver : BroadcastReceiver() {

  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) {
      return
    }

    val consent = ConsentPreferencesStore.load(context)
    val autoSyncEnabled = ConsentPreferencesStore.isAutoSyncEnabled(context)
    val creds = UsageSyncVaultStore.loadCredentials(context)

    if (
      autoSyncEnabled &&
        creds != null &&
        consent.disclosureAcceptedAt != null &&
        !consent.sharingPaused &&
        (consent.usageSharingEnabled || consent.locationSharingEnabled)
    ) {
      UsageSyncScheduler.schedulePeriodicSync(context)
    }
  }
}
