package com.togethertrack.mobile

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.togethertrack.mobile.location.TogetherTrackLocationModule
import com.togethertrack.mobile.sync.TogetherTrackUsageSyncModule
import com.togethertrack.mobile.usagestats.TogetherTrackConsentModule
import com.togethertrack.mobile.usagestats.TogetherTrackUsageStatsModule

class TogetherTrackPackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? {
    return when (name) {
      TogetherTrackUsageStatsModule.NAME -> TogetherTrackUsageStatsModule(reactContext)
      TogetherTrackConsentModule.NAME -> TogetherTrackConsentModule(reactContext)
      TogetherTrackUsageSyncModule.NAME -> TogetherTrackUsageSyncModule(reactContext)
      TogetherTrackLocationModule.NAME -> TogetherTrackLocationModule(reactContext)
      else -> null
    }
  }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider {
    return ReactModuleInfoProvider {
      mapOf(
        TogetherTrackUsageStatsModule.NAME to
          ReactModuleInfo(
            TogetherTrackUsageStatsModule.NAME,
            TogetherTrackUsageStatsModule::class.java.name,
            canOverrideExistingModule = false,
            needsEagerInit = false,
            isCxxModule = false,
            isTurboModule = true,
          ),
        TogetherTrackConsentModule.NAME to
          ReactModuleInfo(
            TogetherTrackConsentModule.NAME,
            TogetherTrackConsentModule::class.java.name,
            canOverrideExistingModule = false,
            needsEagerInit = false,
            isCxxModule = false,
            isTurboModule = true,
          ),
        TogetherTrackUsageSyncModule.NAME to
          ReactModuleInfo(
            TogetherTrackUsageSyncModule.NAME,
            TogetherTrackUsageSyncModule::class.java.name,
            canOverrideExistingModule = false,
            needsEagerInit = false,
            isCxxModule = false,
            isTurboModule = true,
          ),
        TogetherTrackLocationModule.NAME to
          ReactModuleInfo(
            TogetherTrackLocationModule.NAME,
            TogetherTrackLocationModule::class.java.name,
            canOverrideExistingModule = false,
            needsEagerInit = false,
            isCxxModule = false,
            isTurboModule = true,
          ),
      )
    }
  }
}
