package com.togethertrack.mobile.usagestats

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.togethertrack.mobile.specs.NativeConsentPreferencesSpec

@ReactModule(name = TogetherTrackConsentModule.NAME)
class TogetherTrackConsentModule(reactContext: ReactApplicationContext) :
  NativeConsentPreferencesSpec(reactContext) {

  override fun getName(): String = NAME

  override fun getConsentState(promise: Promise) {
    val state = ConsentPreferencesStore.load(reactApplicationContext)
    promise.resolve(toWritableMap(state))
  }

  override fun saveConsentState(
    disclosureAcceptedAt: String?,
    usageSharingEnabled: Boolean,
    locationSharingEnabled: Boolean,
    sharingPaused: Boolean,
    updatedAt: String?,
    promise: Promise,
  ) {
    val saved =
      ConsentPreferencesStore.save(
        context = reactApplicationContext,
        disclosureAcceptedAt = disclosureAcceptedAt,
        usageSharingEnabled = usageSharingEnabled,
        locationSharingEnabled = locationSharingEnabled,
        sharingPaused = sharingPaused,
        updatedAt = updatedAt,
      )
    promise.resolve(toWritableMap(saved))
  }

  override fun clearConsentState(promise: Promise) {
    ConsentPreferencesStore.clear(reactApplicationContext)
    promise.resolve(null)
  }

  private fun toWritableMap(state: PersistedConsentState): WritableMap =
    Arguments.createMap().apply {
      if (state.disclosureAcceptedAt != null) {
        putString("disclosureAcceptedAt", state.disclosureAcceptedAt)
      } else {
        putNull("disclosureAcceptedAt")
      }
      putBoolean("usageSharingEnabled", state.usageSharingEnabled)
      putBoolean("locationSharingEnabled", state.locationSharingEnabled)
      putBoolean("sharingPaused", state.sharingPaused)
      if (state.updatedAt != null) {
        putString("updatedAt", state.updatedAt)
      } else {
        putNull("updatedAt")
      }
    }

  companion object {
    const val NAME = NativeConsentPreferencesSpec.NAME
  }
}
