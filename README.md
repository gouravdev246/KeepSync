# TogetherTrack

**Consent-based, Android-first phone activity-sharing companion and authorized viewer dashboard.**

TogetherTrack allows a device owner to voluntarily share selected daily screen-time/app-usage summaries and optional location history with explicitly paired viewers through a secure web dashboard.

## Core Privacy & Consent Commitments

- **Off by default:** Both screen-time sharing and location sharing remain disabled until the device owner reviews an explicit in-app disclosure and enables them.
- **No covert tracking:** No stealth mode, no accessibility scraping, no message/keystroke/notification content capture, and no OS permission bypasses.
- **Visible status & control:** Active sharing scopes, paired viewers, OS permission health, last sync timestamp, and pause/revoke/delete controls are always accessible.
- **Server-enforced authorization:** Viewers can only inspect devices and scopes explicitly authorized via active `DeviceShare` records.

## Repository Layout

```text
togethertrack/
  apps/
    api/                 # Node.js + Express + TypeScript backend (Milestone 1+)
    dashboard/           # Next.js + Tailwind CSS + Recharts viewer dashboard (Milestone 3+)
    mobile/              # React Native (Android-first) + Kotlin native modules (Milestone 4+)
  packages/
    shared-types/        # Shared domain contracts & API response envelopes
    shared-validation/   # Shared Zod validation schemas
  docs/
    architecture.md              # Architecture diagram, Android compatibility notes, milestone plan
    security-threat-model.md     # Trust boundaries, threat matrix & security verification checklist
    deployment-and-release.md    # Backend, dashboard & Android debug/release deployment guide
    privacy-and-play-compliance.md # Permissions inventory, privacy notice checklist & Play compliance
  .github/workflows/
    ci.yml               # Automated lint, format, typecheck, build, and test pipeline
  .env.example           # Environment variable template (dummy values only)
  PRD.md                 # Product Requirements Document
  Instructions.md        # Engineering build guide
```

## Prerequisites

- **Node.js:** `>= 22.13.0` (developed on Node `v24.x`)
- **pnpm:** `>= 10.0.0` (`pnpm@12.3.4`)
- **MongoDB Atlas / local MongoDB** (required for `apps/api` runtime; tests use `mongodb-memory-server`)
- **JDK 17 & Android Studio / Android SDK 36/37** (required for native Kotlin/Gradle builds in `apps/mobile`)

## Quick Start & Local Development

```bash
# 1. Install workspace dependencies and copy environment template
pnpm install
cp .env.example .env

# 2. Build shared workspace contracts
pnpm --filter @togethertrack/shared-types build
pnpm --filter @togethertrack/shared-validation build

# 3. Start backend API (http://localhost:4000) and web dashboard (http://localhost:3000)
pnpm --filter @togethertrack/api dev
pnpm --filter @togethertrack/dashboard dev

# 4. Run full monorepo verification pipeline
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

See [docs/deployment-and-release.md](docs/deployment-and-release.md) for production deployment and Android debug/release build steps, [docs/privacy-and-play-compliance.md](docs/privacy-and-play-compliance.md) for Play Store compliance & known limitations, and [docs/security-threat-model.md](docs/security-threat-model.md) for the security checklist.

## Workspace Scripts

| Command             | Description                                                     |
| ------------------- | --------------------------------------------------------------- |
| `pnpm build`        | Builds shared packages and app workspaces in topological order  |
| `pnpm typecheck`    | Runs TypeScript project-reference and per-workspace type checks |
| `pnpm lint`         | Runs ESLint across all packages and apps                        |
| `pnpm format`       | Formats source and config files with Prettier                   |
| `pnpm format:check` | Verifies Prettier formatting without modifying files            |
| `pnpm test`         | Runs Vitest test suites across all workspace packages           |

## Current Milestone Status

- **Completed:**
  - Milestone 0 — Requirements, Android & library compatibility verification, monorepo workspace setup, strict TypeScript/ESLint/Prettier/Vitest tooling, CI pipeline, and architecture documentation.
  - Milestone 1 — Express 5 modular API foundation (`apps/api`), MongoDB/Mongoose `User` & `RefreshToken` models/indexes, Argon2id password hashing, JWT access + rotating HMAC-hashed refresh tokens with reuse detection, Pino log redaction, Helmet/CORS allowlist/rate-limiting, request IDs, and 14 API unit/integration tests.
  - Milestone 2 — Device registration, HMAC-hashed expiring single-use pairing codes/QR, viewer acceptance + owner confirmation, scoped `DeviceShare` records, `ConsentEvent` audit trail, device/share revocation & unlinking, and `DeviceAuthorizationService` scope enforcement.
  - Milestone 3 — Next.js 16 App Router protected dashboard shell (`apps/dashboard`) using `src/proxy.ts`, `HttpOnly` cookie session BFF handlers (`Cache-Control: no-store`), typed `TogetherTrackApiClient`, login/register/pairing flows, device list/overview/usage (Recharts)/location/privacy-settings views, timezone-aware freshness and scope states, loading/empty/error UI, opt-in development fixtures, and dashboard Vitest/RTL tests.
  - Milestone 4 — React Native `0.88.1` Android UsageStats & consent foundation (`apps/mobile`) with Codegen-verified TurboModule specs (`TogetherTrackUsageStats`, `TogetherTrackConsentPreferences`), Kotlin `AppOpsManager` / `Settings.ACTION_USAGE_ACCESS_SETTINGS` / `UsageStatsManager.queryEvents` collector & pure `UsageSessionAggregator` (+ JUnit tests), `SharedPreferences` off-by-default consent store, Prominent Disclosure / Consent Controls / Local Usage Preview UI, Vitest unit/UI/Codegen tests, and manual Android test guide ([apps/mobile/README.md](apps/mobile/README.md)).
  - Milestone 5 — End-to-end daily usage sync across `@togethertrack/shared-types` / `@togethertrack/shared-validation`, `apps/api` (`POST`/`GET /api/v1/devices/:deviceId/usage-daily` with monotonic idempotent upsert, TTL retention, owner consent & viewer scope checks), `apps/dashboard` (daily/weekly Recharts views, period summary metrics, interactive day/range app breakdown, live 403 revocation guard), and `apps/mobile` (`AndroidKeyStore` AES-GCM vault, deduplicating exponential-backoff sync queue, `WorkManager` `2.12.0` worker, stale sync status UI, and app-open/manual sync).
  - Milestone 6 — Optional, opt-in location sharing across `@togethertrack/shared-types` / `@togethertrack/shared-validation`, `apps/api` (`POST`/`GET`/`DELETE /api/v1/devices/:deviceId/location*` with idempotent upserts, `DEFAULT_LOCATION_RETENTION_DAYS` TTL expiration, scope/pause enforcement, and Pino coordinate redaction), `apps/dashboard` (Leaflet/OpenStreetMap `LocationHistoryMap`, stale-location warning, retention notice, and confirmed owner history deletion), and `apps/mobile` (foreground-first consent flow without `ACCESS_BACKGROUND_LOCATION`, `LocationForegroundService` with persistent **Stop sharing** notification, conservative `15–60` min cadence, and AES-GCM encrypted upload queue).
  - Milestone 7 — Privacy & Hardening across `@togethertrack/shared-types` / `@togethertrack/shared-validation`, `apps/api` (per-device retention controls & truncation, `RetentionCleanupService` periodic/TTL sweeps, `GET /devices/:id/export` & `/account/export`, `DELETE /devices/:id/usage-daily`, `/devices/:id/data`, & password-confirmed cascading `/account`, Helmet HSTS/referrer + `no-store`, expanded Pino log redaction, and full authorization matrix tests), `apps/dashboard` (`/account` privacy/export/deletion workspace, usage/device deletion & retention controls, security headers, and zero telemetry in `localStorage`/`sessionStorage`), `apps/mobile` (`usesCleartextTraffic="false"` in release builds and `assertSecureApiBaseUrl` / `openValidatedJsonPostConnection` HTTPS validation), and [docs/security-threat-model.md](docs/security-threat-model.md).
  - Milestone 8 — Release & Documentation: Android `proguard-rules.pro` & Gradle wrapper initialization docs, production API & Next.js deployment guide ([docs/deployment-and-release.md](docs/deployment-and-release.md)), permissions inventory, manual setup steps, privacy notice & Play Console compliance guide, known MVP limitations ([docs/privacy-and-play-compliance.md](docs/privacy-and-play-compliance.md)), and end-to-end physical-device QA checklist ([apps/mobile/README.md](apps/mobile/README.md)).
- **Status:** All MVP Milestones (`0–8`) are complete and verified for the TypeScript/Node workspace; physical Android hardware/Gradle runtime QA steps are documented in [apps/mobile/README.md](apps/mobile/README.md).
