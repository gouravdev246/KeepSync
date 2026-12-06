# TogetherTrack Architecture & Milestone Plan

## 1. Product & Consent Principles

TogetherTrack is an **Android-first, consent-based phone activity-sharing companion**. Every layer enforces transparent, user-controlled sharing:

- **Off by default:** Screen-time/usage sharing and location sharing are both disabled until the device owner reviews an in-app disclosure and explicitly toggles each scope on.
- **No covert collection:** No stealth mode, no accessibility-service scraping, no keystroke/message/notification content capture, and no OS permission bypasses.
- **Visible status:** Active sharing scopes, paired viewers, last sync timestamp, OS permission health, and pause/revoke controls remain visible inside the mobile app and Android foreground-service notifications when active.
- **Server-enforced authorization:** All viewer queries verify authenticated identity and an active `DeviceShare` record with the matching scope (`usage` or `location`).

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
  subgraph Android["Android Mobile App (apps/mobile - RN 0.88 + Kotlin)"]
    UI["Consent & Controls UI (TS)"]
    KS["Android Keystore (react-native-keychain)"]
    USM["Kotlin UsageStatsModule (UsageStatsManager / AppOps)"]
    WM["WorkManager Sync Worker (Deferrable Usage Upload)"]
    LOC["Location Foreground Service (foregroundServiceType=location)"]
    UI --> KS
    UI --> USM
    UI --> WM
    UI --> LOC
  end

  subgraph Shared["Shared Contracts (packages/*)"]
    ST["@togethertrack/shared-types"]
    SV["@togethertrack/shared-validation (Zod v4)"]
  end

  subgraph Backend["API Server (apps/api - Node 24 + Express 5 + TS)"]
    MW["Auth, Rate Limit, Helmet, CORS, Request ID"]
    SVC["Auth, Pairing, Consent, Usage, Location Services"]
    REPO["Mongoose Repositories & TTL/Unique Indexes"]
    MW --> SVC --> REPO
  end

  subgraph DB["MongoDB Atlas"]
    MONGO[("Users, Devices, DeviceShares,\nConsentEvents, UsageDaily,\nLocationPoints, PairingCodes")]
  end

  subgraph Web["Viewer Dashboard (apps/dashboard - Next.js 16 + Tailwind 4)"]
    NEXT["Protected App Router Pages & Typed API Client"]
    CHARTS["Recharts Usage Breakdown & Freshness Indicators"]
    MAP["Leaflet / OpenStreetMap History View"]
    NEXT --> CHARTS
    NEXT --> MAP
  end

  WM -- "HTTPS + Bearer JWT" --> MW
  LOC -- "HTTPS + Bearer JWT" --> MW
  NEXT -- "HTTPS + Auth Cookies / Tokens" --> MW
  REPO --> MONGO
  Shared -. "Shared DTOs & Schemas" .-> Android
  Shared -. "Shared DTOs & Schemas" .-> Backend
  Shared -. "Shared DTOs & Schemas" .-> Web
```

---

## 3. Verified Android API & Library Compatibility

Checked against current Android 14–16 (API 34–36) platform rules, Google Play Developer Policies, and npm registry package metadata:

### Android Platform & SDK Targets

- **Android SDK Targets:** `minSdkVersion = 24` (Android 7.0; `26` recommended for uniform `NotificationChannel` support without pre-Oreo branches), `compileSdkVersion = 36`, `targetSdkVersion = 36` (Android 16; meets Google Play API 35/36 target requirements).
- **Java / Gradle Toolchain (Milestone 4+):** JDK 17 baseline for React Native 0.88.1 (`node: "^22.13.0 || ^24.3.0 || >=26.0.0"`), Kotlin 2.0+, and 16 KB page-size compliant native binaries.

### Usage Access (`UsageStatsManager`)

- `android.permission.PACKAGE_USAGE_STATS` is a **special system-level protected permission** that cannot be requested with `requestPermissions()`.
- Availability must be checked via `AppOpsManager.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, ...)` (`MODE_ALLOWED`), and enabled manually by the user via `Settings.ACTION_USAGE_ACCESS_SETTINGS` after an explicit in-app **Prominent Disclosure** and affirmative consent action.
- Querying relies on `UsageStatsManager.queryUsageStats(...)` for bounded intervals; no screen contents or in-app activity are inferred.

### Background Sync (`WorkManager`)

- `androidx.work:work-runtime-ktx:2.10+` is used for deferrable usage summary uploads (triggered on app open and opportunistically in the background).
- **Platform constraints:** WorkManager execution is deferrable, not exact real-time, and is subject to Doze, App Standby buckets, and OEM battery savers. The UI must surface `lastSuccessfulSyncAt` and freshness rather than guaranteeing exact periodic intervals.
- **Android 15+ FGS quotas:** Avoid abusing `dataSync` foreground services (6-hour daily quota); reserve foreground services strictly for active `location` tracking when permitted.

### Location & Foreground Services

- **Permissions flow:** Request foreground location (`ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION`) first with an in-app disclosure. Only request `ACCESS_BACKGROUND_LOCATION` if ongoing background sharing is explicitly opted into and justified.
- **Android 14–16 Foreground Service requirements:** Declare `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION`, annotate `<service android:foregroundServiceType="location" android:exported="false" />`, and invoke `ServiceCompat.startForeground(..., ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)` with a persistent notification and an explicit **Stop** action.
- **Google Play Console Compliance:** Both `PACKAGE_USAGE_STATS` and location/foreground-service usage require in-app prominent disclosure, Data Safety form accuracy, privacy policy links, and Play Console permissions declaration (including demonstration video before public Play release).

### Package & Toolchain Compatibility

- **TypeScript & Linting:** `typescript@^5.9.3` with `eslint@^9.39.5` and `typescript-eslint@^8.74.0` (`eslint-config-prettier/flat` v10). (TypeScript `7.0.x` removes the JS compiler API needed by `typescript-eslint`, and `eslint@10` conflicts with `@react-native/eslint-config@0.88.1`, so pinning TS `~5.9` and ESLint `~9.39` keeps the whole monorepo aligned.)
- **Backend (`apps/api`):** `express@^5.3.0` (native async promise error forwarding), `mongoose@^9.13.2`, `zod@^4.6.7`, `argon2@^0.45.2`, `helmet@^8.3.0`, `express-rate-limit@^8.7.5`, `pino@^10.4.0`.
- **Dashboard (`apps/dashboard`):** `next@^16.5.0`, `react@^19.3.1`, `tailwindcss@^4.3.5`, `recharts@^3.11.3`, Leaflet/OpenStreetMap for map history.
- **Mobile (`apps/mobile`, Milestone 4+):** `react-native@^0.88.1` (New Architecture / TurboModules), `react-native-keychain@^11.0.0` (saved **without** `BIOMETRY_ANY` / user-presence flags for tokens that background WorkManager sync needs to read, plus graceful handling of Direct Boot / locked keystore exceptions), `react-native-permissions@^5.7.0`, `@react-native-community/geolocation@^3.4.0`.

---

## 4. Conservative Defaults for Open PRD Questions

Documented per `PRD.md` §12 and `Instructions.md` §4 Rule 12:

| Topic                  | Conservative MVP Default                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| Android SDK versions   | `minSdkVersion = 24` (or `26`), `compileSdkVersion = 36`, `targetSdkVersion = 36`                         |
| Location sharing       | Optional, off by default, introduced in Milestone 6 after usage sync                                      |
| Multiple viewers       | Supported by `DeviceShare` model, capped at `5` active viewers per device by default                      |
| Data retention         | Usage summaries: `30` days; Location history: `7` days (configurable within safe bounds)                  |
| Companion chat feature | Out of scope for MVP to keep privacy surface minimal                                                      |
| Map & hosting          | OpenStreetMap / Leaflet (API-key-free MVP default, configurable tile URL); Node + MongoDB Atlas + Next.js |

---

## 5. Milestone-Based Implementation Plan

- [x] **Milestone 0 — Requirements & Environment**
  - Verify Android APIs, Play Policy constraints, and package compatibility.
  - Initialize pnpm monorepo (`apps/api`, `apps/dashboard`, `apps/mobile`, `packages/shared-types`, `packages/shared-validation`).
  - Configure strict TypeScript (`tsconfig.base.json`), ESLint 9 flat config, Prettier, Vitest, `.env.example`, `README.md`, `docs/architecture.md`, and GitHub Actions CI.
- [x] **Milestone 1 — API Foundation**
  - Express 5 modular architecture (routes, controllers, services, repositories), MongoDB/Mongoose connection & indexes, request IDs, Pino redacting logger, Helmet/CORS/rate-limiting, Argon2id password hashing, JWT access + rotating refresh tokens, auth & validation tests.
- [x] **Milestone 2 — Pairing & Consent**
  - Device registration, single-use hashed expiring pairing codes/QR, authenticated viewer acceptance + owner confirmation, scoped `DeviceShare` records, `ConsentEvent` audit trail, revocation/unlinking, authorization & edge-case tests.
- [x] **Milestone 3 — Dashboard Shell**
  - Next.js 16 App Router protected routes (`src/proxy.ts` + `HttpOnly` cookies + BFF route handlers), typed `TogetherTrackApiClient`, login/register/pairing pages, device list, overview cards, usage (Recharts), location, and privacy/device settings pages, freshness/permission states, empty/loading/error states, opt-in dev fixtures, and dashboard Vitest/RTL tests.
- [x] **Milestone 4 — Android UsageStats Module**
  - React Native `0.88.1` Android app & Gradle config (`minSdk = 24`, `targetSdk = 36`, `compileSdk = 37`), typed TurboModule specs (`NativeUsageStats`, `NativeConsentPreferences`) verified with `@react-native/codegen`, Kotlin `UsageAccessChecker` (`AppOpsManager` + `ACTION_USAGE_ACCESS_SETTINGS`), `UsageStatsCollector` (`UsageStatsManager.queryEvents`), pure Kotlin `UsageSessionAggregator` + JUnit tests, `ConsentPreferencesStore`, Prominent Disclosure / Consent Controls / Local Usage Preview React Native UI, Vitest UI & bridge tests, and physical-device setup/testing guide (`apps/mobile/README.md`).
- [x] **Milestone 5 — Usage Sync**
  - Encrypted AndroidKeyStore AES-GCM sync queue (`SecureSyncVault`, `UsageSyncVaultStore`, `SyncQueueLogic` + JUnit tests), `WorkManager` `2.12.0` opportunistic/periodic sync worker (`UsageSyncWorker`) & `NativeUsageSync` TurboModule, TypeScript retry/backoff queue & `SyncStatusCard`, idempotent Express/Mongoose `(deviceId, localDate)` upsert & query endpoints (`POST`/`GET /api/v1/devices/:deviceId/usage-daily`) with owner consent & viewer scope checks + retention TTL, dashboard daily/weekly Recharts rollups & range/day breakdown, and backend/mobile/dashboard Vitest suites.
- [x] **Milestone 6 — Optional Location Sharing**
  - Opt-in location toggle, foreground-first permission prompt (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` + `POST_NOTIFICATIONS`, omitting `ACCESS_BACKGROUND_LOCATION`), Android foreground service (`LocationForegroundService`, `foregroundServiceType="location"`) with persistent Stop notification (`ACTION_STOP_LOCATION_SHARING`), conservative cadence (`15–60` min, `PRIORITY_BALANCED_POWER_ACCURACY`), `POST`/`GET`/`DELETE /api/v1/devices/:deviceId/location*` endpoints with TTL retention and log redaction, stale-vs-live indicator, Leaflet/OpenStreetMap history map (`LocationHistoryMap`) with owner delete confirmation, & physical-device test checklist.
- [x] **Milestone 7 — Privacy & Hardening**
  - Configurable per-device retention (`usageRetentionDays`, `locationRetentionDays`) with immediate truncation, server-enforced consent audit events (`retention_updated`, `data_deleted`, `data_exported`), owner/device and account JSON exports (`/devices/:id/export`, `/account/export`), owner usage/device data deletion (`DELETE /usage-daily`, `/data`), password-confirmed cascading `DELETE /api/v1/account`, deterministic `RetentionCleanupService` & startup index/cleanup jobs, dashboard `/account` workspace + security response headers, Android release `usesCleartextTraffic=false` + HTTPS transport guards, expanded Pino log redaction & sanitized error logs, comprehensive authorization matrix integration tests (`privacy-hardening.integration.test.ts`), and [security-threat-model.md](security-threat-model.md).
- [x] **Milestone 8 — Release & Documentation**
  - Android debug/release build guide (`proguard-rules.pro`, Gradle wrapper setup, release signing & `usesCleartextTraffic="false"` checks), backend & dashboard deployment runbook ([deployment-and-release.md](deployment-and-release.md)), Play Console Data Safety, Usage Access & `location` FGS compliance checklist, manual Android setup guide, and known MVP limitations ([privacy-and-play-compliance.md](privacy-and-play-compliance.md)), plus physical-device QA steps ([apps/mobile/README.md](../apps/mobile/README.md)).
