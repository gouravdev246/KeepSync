# TogetherTrack Mobile (`@togethertrack/mobile`)

React Native `0.88.1` + Kotlin Android client implementing transparent Usage Access consent, prominent disclosure, and local app-usage preview (`UsageStatsManager` + `AppOpsManager`).

## Native Module Architecture

- **TypeScript TurboModule Specs** (`src/specs/`):
  - `NativeUsageStats` (`TogetherTrackUsageStats`): checks Android `AppOpsManager` Usage Access status (`granted` | `denied` | `unavailable`), opens `Settings.ACTION_USAGE_ACCESS_SETTINGS` only when tapped by the user, and queries bounded foreground usage sessions (`queryUsageSummary(startTimeMs, endTimeMs)`).
  - `NativeConsentPreferences` (`TogetherTrackConsentPreferences`): persists non-secret user consent toggles (`disclosureAcceptedAt`, `usageSharingEnabled`, `locationSharingEnabled`, `sharingPaused`) via `MODE_PRIVATE` `SharedPreferences` (`off` by default).
  - `NativeUsageSync` (`TogetherTrackUsageSync`): configures encrypted upload sessions, triggers immediate/opportunistic `WorkManager` sync (`UsageSyncWorker`), reports queue/freshness status, and wipes sync state on pause/disable/unlink.
  - `NativeLocationSharing`: manages explicit foreground-first location consent checks, starts/stops `LocationForegroundService`, configures conservative upload cadence, reports queue/freshness status, and clears queued points immediately on disable, permission revocation, pause, logout, or unlink.
- **Android Kotlin Implementation** (`android/app/src/main/java/com/togethertrack/mobile/`):
  - `UsageSessionAggregator.kt`: pure Kotlin chronological sweep over `UsageEvents` that closes active foreground sessions on `SCREEN_OFF`, `KEYGUARD_SHOWN`, and `DEVICE_SHUTDOWN`, flags partial boundary windows, and excludes screen-off time.
  - `UsageAccessChecker.kt` & `UsageStatsCollector.kt`: system checks against `AppOpsManager.OPSTR_GET_USAGE_STATS` and `UsageStatsManager.queryEvents(...)`, resolving visible launcher labels via `<queries>` without `QUERY_ALL_PACKAGES`.
  - `SecureSyncVault.kt`, `UsageSyncVaultStore.kt`, `SyncQueueLogic.kt`, `UsageApiUploader.kt`, & `UsageSyncWorker.kt`: Android Keystore AES-GCM encrypted credential/queue storage (with monotonic deduplication by `(deviceId, localDate)`, immediate deletion on successful upload, exponential backoff retries, single-retry refresh on HTTP `401`, shared `openValidatedJsonPostConnection` / `assertSecureApiBaseUrl` HTTPS transport guard with `usesCleartextTraffic="false"` in release builds, and `WorkManager` `2.12.0` network-constrained periodic/opportunistic scheduling).
  - `location/` (`LocationCadencePolicy.kt`, `LocationVaultStore.kt`, `LocationApiUploader.kt`, `LocationForegroundService.kt`, `TogetherTrackLocationModule.kt`) & `LocationCadencePolicyTest.kt`: explicit `foregroundServiceType="location"` foreground service with `PRIORITY_BALANCED_POWER_ACCURACY`, clamped cadence (`min = 15`, `default = 20`, `max = 60` minutes), persistent **Stop sharing** notification (`ACTION_STOP_LOCATION_SHARING`), encrypted vault storage, and token-refresh upload; `ACCESS_BACKGROUND_LOCATION` is intentionally omitted because location updates run strictly via the user-visible foreground service.

## Android Prerequisites

To compile the native Android app and run Kotlin JVM tests locally:

- **JDK 17** (`JAVA_HOME` configured)
- **Android SDK** (`ANDROID_HOME` configured) with:
  - Android SDK Platform **36 / 37** (`compileSdkVersion = 37`, `targetSdkVersion = 36`, `minSdkVersion = 24`)
  - Android SDK Build-Tools `37.0.0`
  - Android NDK `27.1.12297006` (configured in `android/build.gradle`)
- **Node.js `>= 22.13` & pnpm `12.3.4`**

## Commands

Run from `apps/mobile/`:

```bash
# TypeScript lint, typecheck, Codegen schema verification, and JS/UI Vitest suite
pnpm --filter @togethertrack/mobile lint
pnpm --filter @togethertrack/mobile typecheck
pnpm --filter @togethertrack/mobile test

# Initialize Gradle wrapper once on an Android workstation (wrapper JAR/scripts are omitted from this repo)
cd android
gradle wrapper --gradle-version 9.4.1

# Run pure Kotlin JUnit unit tests (requires JDK 17 + Android SDK)
./gradlew :app:testDebugUnitTest    # Windows: gradlew.bat :app:testDebugUnitTest

# Build and install debug APK onto a connected USB-debugging Android device
pnpm --filter @togethertrack/mobile android

# Build release Android App Bundle (configure upload signing credentials outside git first)
./gradlew :app:bundleRelease
```

See [docs/deployment-and-release.md](../../docs/deployment-and-release.md) for keystore creation and Play signing details, and [docs/privacy-and-play-compliance.md](../../docs/privacy-and-play-compliance.md) for Google Play permissions declarations and known limitations.

## Manual Physical-Device Test Checklist (Android 14–16)

1. **Default-Off & Prominent Disclosure Gate**
   - Freshly install the debug build on an Android device.
   - Verify the persistent banner displays **Off by default — Review disclosure first** and both sharing switches (`Screen-time & app-usage summaries` and `Optional location sharing`) are **disabled and OFF**.
   - Verify Android Settings does **not** open automatically on startup.
2. **Consent Unlock & Usage Access Guidance**
   - Read the disclosure card and tap **I understand — unlock sharing controls**.
   - Toggle **Screen-time & app-usage summaries** ON. Notice the banner reports **Usage Access required in Android Settings** (does not pretend collection works without permission).
   - Tap **Open Usage Access Settings**, verify Android navigates to **Special app access > Usage access** (`TogetherTrack`), and enable access manually.
   - Return to TogetherTrack; verify `AppState` focus refresh updates the badge to **Granted** and loads today's **Local Usage Preview** with local date, timezone, last-read timestamp, and top foreground apps.
3. **Consent Persistence & Immediate Stop on Disable/Pause**
   - Force-close and relaunch TogetherTrack; confirm consent toggles remain persisted.
   - Tap **Pause all sharing** (and verify status changes to **Paused by device owner**), then resume and toggle Screen-time sharing **OFF**.
4. **Mid-Session Permission Revocation**
   - While TogetherTrack is running with a populated preview, open Android Settings and revoke **Usage access** for TogetherTrack.
   - Switch back to TogetherTrack (or tap **Re-check permission**); verify status updates to **Denied in Android Settings**, local preview clears gracefully without crashing, and no nagging permission loop appears.
5. **Empty & Partial States**
   - Test on a newly provisioned profile or immediately after midnight before other apps are opened to confirm the **No usage recorded in this window** empty state renders clearly.
   - Use apps across midnight or across screen lock/unlock (`KEYGUARD_SHOWN` / screen off) and verify locked time is excluded from app foreground durations.
6. **OEM Battery & Background Notes**
   - On Samsung One UI, Xiaomi MIUI/HyperOS, or ColorOS devices, verify that `Usage Access` stays intact and observe that WorkManager runs opportunistically without promising exact intervals when Doze/OEM battery savers are active.
7. **Offline Queue, Retry, & Immediate Stop on Disable (Milestone 5)**
   - Turn on Airplane mode, tap **Sync now**, and verify `Queued daily summaries awaiting upload` increments while no data is lost.
   - Re-enable Wi-Fi/cellular data, tap **Sync now** (or allow `WorkManager` to run on network restoration), verify queue drains to `0`, `Last successful sync` updates, and the Dashboard displays the updated daily/weekly chart cleanly without duplicate entries.
   - Toggle sharing **OFF** or tap **Pause all sharing** and verify WorkManager jobs cancel and queued summaries are cleared.

8. **Optional Location Sharing, Persistent Notification, Revocation, & History Deletion (Milestone 6)**
   - Verify location sharing is **OFF** by default and that toggling it on displays the foreground disclosure explaining battery-aware `15–60` minute updates (default `20` minutes) before requesting `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` and `POST_NOTIFICATIONS` (without requesting `ACCESS_BACKGROUND_LOCATION`).
   - Confirm the persistent Android foreground service notification appears while location sharing is active, and verify tapping **Stop sharing** in the notification immediately stops `LocationForegroundService` and clears queued points.
   - Revoke location permission in Android Settings mid-session and confirm collection stops immediately; toggle sharing back on, record a point, open the Dashboard location page to inspect the Leaflet/OpenStreetMap history view and stale (`"not live"`) indicator, and test owner **Delete location history** confirmation removal.

9. **End-to-End Privacy, Data Export, Deletion & Release QA (Milestones 7–8)**
   - Confirm viewer revocation and device unlink in Dashboard immediately block uploads from mobile (returning 403/404 handling cleanly without infinite retry loops).
   - Export account and device JSON bundles on `/account` and `/devices/[deviceId]/settings` and confirm no tokens or hashes appear.
   - Test owner **Delete usage history**, **Delete all stored device data**, and password-verified **Delete my account** (`/account`), verifying subsequent API calls with prior JWT/refresh tokens fail immediately (`401`).
   - Install a release-signed build built against HTTPS API staging URLs and confirm non-HTTPS non-local API URLs are blocked by Android `usesCleartextTraffic="false"` and `openValidatedJsonPostConnection`.
