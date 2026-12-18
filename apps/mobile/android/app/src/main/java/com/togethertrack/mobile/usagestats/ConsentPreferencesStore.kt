package com.togethertrack.mobile.usagestats

import android.content.Context
import android.content.SharedPreferences

data class PersistedConsentState(
  val disclosureAcceptedAt: String?,
  val usageSharingEnabled: Boolean,
  val locationSharingEnabled: Boolean,
  val sharingPaused: Boolean,
  val updatedAt: String?,
)

/**
 * Private SharedPreferences persistence for non-secret user consent toggles.
 * All sharing options default to false until the owner explicitly opts in.
 */
object ConsentPreferencesStore {

  private const val PREFS_NAME = "togethertrack_consent_prefs"
  private const val KEY_DISCLOSURE_ACCEPTED_AT = "disclosure_accepted_at"
  private const val KEY_USAGE_SHARING_ENABLED = "usage_sharing_enabled"
  private const val KEY_LOCATION_SHARING_ENABLED = "location_sharing_enabled"
  private const val KEY_SHARING_PAUSED = "sharing_paused"
  private const val KEY_UPDATED_AT = "updated_at"
  private const val KEY_AUTO_SYNC_ENABLED = "auto_sync_enabled"

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun load(context: Context): PersistedConsentState {
    val store = prefs(context)
    val disclosureAcceptedAt = store.getString(KEY_DISCLOSURE_ACCEPTED_AT, null)
    val disclosureReviewed = !disclosureAcceptedAt.isNullOrBlank()
    return PersistedConsentState(
      disclosureAcceptedAt = if (disclosureReviewed) disclosureAcceptedAt else null,
      usageSharingEnabled = disclosureReviewed && store.getBoolean(KEY_USAGE_SHARING_ENABLED, false),
      locationSharingEnabled =
        disclosureReviewed && store.getBoolean(KEY_LOCATION_SHARING_ENABLED, false),
      sharingPaused = store.getBoolean(KEY_SHARING_PAUSED, false),
      updatedAt = store.getString(KEY_UPDATED_AT, null),
    )
  }

  fun save(
    context: Context,
    disclosureAcceptedAt: String?,
    usageSharingEnabled: Boolean,
    locationSharingEnabled: Boolean,
    sharingPaused: Boolean,
    updatedAt: String?,
  ): PersistedConsentState {
    val disclosureReviewed = !disclosureAcceptedAt.isNullOrBlank()
    val sanitized =
      PersistedConsentState(
        disclosureAcceptedAt = if (disclosureReviewed) disclosureAcceptedAt else null,
        usageSharingEnabled = disclosureReviewed && usageSharingEnabled,
        locationSharingEnabled = disclosureReviewed && locationSharingEnabled,
        sharingPaused = sharingPaused,
        updatedAt = updatedAt,
      )

    prefs(context)
      .edit()
      .putString(KEY_DISCLOSURE_ACCEPTED_AT, sanitized.disclosureAcceptedAt)
      .putBoolean(KEY_USAGE_SHARING_ENABLED, sanitized.usageSharingEnabled)
      .putBoolean(KEY_LOCATION_SHARING_ENABLED, sanitized.locationSharingEnabled)
      .putBoolean(KEY_SHARING_PAUSED, sanitized.sharingPaused)
      .putString(KEY_UPDATED_AT, sanitized.updatedAt)
      .apply()

    return sanitized
  }

  fun isAutoSyncEnabled(context: Context): Boolean =
    prefs(context).getBoolean(KEY_AUTO_SYNC_ENABLED, true)

  fun setAutoSyncEnabled(context: Context, enabled: Boolean): Boolean {
    prefs(context).edit().putBoolean(KEY_AUTO_SYNC_ENABLED, enabled).apply()
    return enabled
  }

  fun clear(context: Context) {
    prefs(context).edit().clear().apply()
  }
}
