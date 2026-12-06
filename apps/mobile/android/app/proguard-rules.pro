# TogetherTrack Android Release ProGuard / R8 Rules
# Note: Enable minifyEnabled = true in apps/mobile/android/app/build.gradle only after testing release AABs on physical Android devices.

# Preserve React Native TurboModule Codegen specs and native module entry points
-keep class com.togethertrack.mobile.TogetherTrackPackage { *; }
-keep class com.togethertrack.mobile.specs.** { *; }
-keepclassmembers class com.togethertrack.mobile.** {
    @com.facebook.react.bridge.ReactMethod <methods>;
    @com.facebook.react.turbomodule.core.interfaces.TurboModule <methods>;
}

# Preserve WorkManager worker instantiated via reflection
-keep class com.togethertrack.mobile.sync.UsageSyncWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Preserve Android Foreground Service referenced in AndroidManifest.xml
-keep class com.togethertrack.mobile.location.LocationForegroundService { *; }
