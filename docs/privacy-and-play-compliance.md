# TogetherTrack Privacy Notice, Android Permissions, & Play Policy Compliance

This document summarizes TogetherTrack's required Android permissions, manual permission setup, in-app privacy notice content, Google Play policy review checklist, and known MVP limitations for **Milestone 8 — Release and Documentation**.

---

## 1. Required Android Permissions Inventory

All declared permissions live in [AndroidManifest.xml](../apps/mobile/android/app/src/main/AndroidManifest.xml):

| Permission / Query                                                      | Type                     | Purpose & Least-Privilege Scope                                                                                                        | User Flow                                                                                                    |
| ----------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `android.permission.INTERNET`                                           | Normal                   | Upload encrypted daily summaries and optional location points to the configured TogetherTrack API over HTTPS.                          | Granted automatically at install; no data uploads until user enables consent scopes and signs in.            |
| `android.permission.PACKAGE_USAGE_STATS`                                | Special App Access       | Query aggregate daily foreground app durations via `UsageStatsManager.queryEvents(...)`. Never captures screen contents or keystrokes. | In-app **Prominent Disclosure** gate -> user taps **Open Usage Access Settings** -> toggles access manually. |
| `<queries>` (`ACTION_MAIN` + `LAUNCHER`)                                | Package Visibility Query | Resolve user-friendly app names/icons for launcher apps only, explicitly avoiding broad `QUERY_ALL_PACKAGES`.                          | Scoped automatically by Android 11+ package visibility rules.                                                |
| `android.permission.ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION`    | Runtime (Optional)       | Collect coordinates + accuracy only when owner explicitly opts into **Optional location sharing**.                                     | Off by default; foreground disclosure shown first, then runtime OS dialog on explicit user tap.              |
| `android.permission.FOREGROUND_SERVICE` & `FOREGROUND_SERVICE_LOCATION` | Foreground Service       | Power `LocationForegroundService` (`foregroundServiceType="location"`) when active location sharing is turned ON.                      | Starts strictly after user opt-in and shows persistent notification with **Stop sharing** action.            |
| `android.permission.POST_NOTIFICATIONS`                                 | Runtime (Android 13+)    | Ensure the user sees the persistent foreground-service notification while optional location sharing is running.                        | Requested alongside foreground location only when location sharing is being enabled.                         |

**Intentionally Omitted Permissions:**

- `ACCESS_BACKGROUND_LOCATION`: Omitted because active optional location updates run transparently inside `LocationForegroundService` with a persistent notification and stop action.
- `QUERY_ALL_PACKAGES`, `BIND_ACCESSIBILITY_SERVICE`, `READ_SMS`, `READ_CALL_LOG`, `SYSTEM_ALERT_WINDOW`: Strictly omitted in accordance with [PRD.md](../PRD.md) non-goals.

---

## 2. Exact Manual Android Setup Steps (Device Owner)

1. Install TogetherTrack and confirm initial banner displays **Off by default — Review disclosure first**.
2. Read the Prominent Disclosure explaining what categories exist, who can see them, and how to pause/revoke at any time; tap **I understand — unlock sharing controls**.
3. Sign in and pair your device with an authorized viewer by generating a 10-character single-use pairing code on the Dashboard (`/devices/[deviceId]/settings`), waiting for the viewer to submit it (`/pairing`), and clicking **Confirm & Activate** with chosen scopes (`usage` and/or `location`).
4. **Screen-time & app-usage setup (optional scope):**
   - Toggle **Screen-time & app-usage summaries** ON.
   - Tap **Open Usage Access Settings**.
   - In Android **Settings > Apps > Special app access > Usage access**, select **TogetherTrack** and toggle **Allow usage tracking** ON, then return to the app.
5. **Location sharing setup (optional scope, off by default):**
   - Toggle **Optional location sharing** ON.
   - Read the foreground location explanation and accept the OS foreground location prompt (`While using the app`) and notifications prompt (`Allow`).
   - Verify the ongoing **TogetherTrack Location Sharing Active** notification appears in the Android shade with the **Stop sharing** action button.

---

## 3. In-App & Web Privacy Notice Content Checklist

Publish a public privacy policy URL before Play Store submission covering every behavior implemented in TogetherTrack:

- **What is collected (only when opted in):**
  - Daily app foreground duration summaries (`localDate`, `timezone`, launcher `packageName`/`displayName`, `foregroundMinutes`, collection timestamp).
  - Optional location points (`latitude`, `longitude`, `accuracyMeters`, `recordedAt` timestamp) when location sharing is enabled.
  - Account email, Argon2id-hashed password, registered device metadata, and timestamped consent audit log (`ConsentEvent`).
- **What is NOT collected:** Message contents, notification bodies, keystrokes, passwords from other apps, call logs, browser history, photos, or accessibility events.
- **Who sees shared data:** Only authenticated viewer(s) explicitly approved by the device owner for the granted scope(s), until revoked, paused, or unlinked.
- **Retention & User Deletion Rights:**
  - Default retention: **30 days** for daily usage summaries (`1–365d` configurable) and **7 days** for location history (`1–90d` configurable), enforced automatically by server TTL indexes and hourly `RetentionCleanupService` sweeps.
  - Owners can export JSON archives (`/devices/:id/export`, `/account/export`), delete usage history, delete location history, delete all stored device data (`/devices/:id/data`), or permanently erase their entire account (`/account`).

---

## 4. Google Play Console Pre-Release Compliance Checklist

Before submitting to Google Play production or closed testing, complete and verify these Play Console declarations:

1. **Prominent Disclosure & Consent (User Data & Permissions Policies):**
   - [x] In-app disclosure appears _before_ `PACKAGE_USAGE_STATS` settings redirect and _before_ foreground location runtime prompts.
   - [x] Disclosure states what data is accessed, why, and that it is shared with paired viewers on the dashboard.
   - [x] Sharing switches default to OFF; denial does not trap the user in an infinite settings redirect loop.
2. **Usage Access (`PACKAGE_USAGE_STATS`) Declaration:**
   - [ ] Submit Play Console **Sensitive Permissions / App Access** declaration explaining that the core purpose of TogetherTrack is voluntary, consent-based digital activity sharing with a paired viewer.
   - [ ] Record and attach the required **demonstration video** showing: app launch -> Prominent Disclosure -> user tap opening Android Usage Access Settings -> manual permission toggle -> visible active status & local preview -> toggle OFF / pause stopping collection.
3. **Location & Foreground Service (`location`) Declaration:**
   - [ ] Declare `foregroundServiceType="location"` in Play Console App Content, documenting that location updates run only when explicitly toggled ON by the device owner with a persistent notification + **Stop sharing** action.
   - [ ] Confirm `ACCESS_BACKGROUND_LOCATION` is **absent** from merged release APK/AAB manifests (using Play Console Bundle Explorer / Android Studio APK Analyzer).
4. **Data Safety Form Alignment:**
   - **Collected data types:** Email address (Account Management), App Info / App Activity metrics (when `usage` enabled), Approximate/Precise Location (optional, user-controlled, when `location` enabled).
   - **Data security:** Encrypted in transit via HTTPS (`usesCleartextTraffic="false"` in release builds), encrypted at rest on device (`AndroidKeyStore` AES-GCM vault), password-protected account erasure (`DELETE /api/v1/account`) + web data deletion path published in Play Console **Delete account URL** field (`/account`).
5. **Play App Signing & Target SDK:**
   - [x] Targets Android 16 (`targetSdkVersion = 36`, `minSdkVersion = 24`), meeting current Google Play target API requirements.

---

## 5. Known MVP Limitations

Review these real-world Android, network, and environment constraints honestly with stakeholders and beta testers:

1. **Non-Real-Time Deferred Sync:** WorkManager usage sync is opportunistic and subject to Android Doze mode, App Standby buckets, battery saver mode, and network availability. Sync latency is surfaced honestly via `lastSuccessfulSyncAt` and **Stale** indicators rather than promising fixed intervals.
2. **OEM Background Restrictions:** Manufacturers such as Samsung (One UI Sleeping Apps), Xiaomi (MIUI/HyperOS Battery Saver), OPPO/Realme (ColorOS), and Vivo may restrict or terminate background WorkManager jobs or foreground services if battery restrictions are tightened by the OS or user.
3. **Foreground-Service-Only Location Sharing:** By design (to comply with Play Policy and avoid `ACCESS_BACKGROUND_LOCATION`), location updates stop when the user taps **Stop sharing**, revokes permission, pauses sharing, unlinks the device, or the OS kills the service under extreme memory/battery pressure.
4. **OpenStreetMap Public Tile Rate Limits:** The MVP defaults `NEXT_PUBLIC_MAP_TILE_URL` to `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. For public production traffic, replace this environment variable with a dedicated tile provider API or self-hosted tile server respecting tile usage policies.
5. **Multi-Account / Multi-Device Companion UX on Mobile:** Mobile currently operates against a single configured session credential & active device at a time; account registration, pairing acceptance, data export, and account deletion workflows live primarily in the web dashboard (`apps/dashboard`).
6. **Local Environment Verification Scope:** On this development host without JDK 17 or Android SDK installed, TypeScript/Vitest/Supertest/MongoMemoryServer/Next.js builds & `@react-native/codegen` Java spec generation passed, whereas Gradle `.apk`/`.aab` compilation, Kotlin JUnit execution, and physical Android 14–16 runtime checks (Doze, notification Stop button, Settings revocation) must be run on an Android workstation before release.
