# TogetherTrack Deployment & Release Guide

This document covers local verification, production deployment for `apps/api` and `apps/dashboard`, and Android debug/release build steps for `apps/mobile`.

---

## 1. Environment Configuration & Secret Generation

Copy [.env.example](../.env.example) to `.env` for local development. **Never commit `.env`, upload keystores, or real credentials to source control.**

Generate distinct high-entropy secrets for production (`48` random bytes = `96` hex chars each):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Generate separate values for:

- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET` (must differ from `JWT_ACCESS_SECRET`)
- `PAIRING_CODE_SECRET`

`apps/api` ([env.ts](../apps/api/src/config/env.ts)) rejects wildcard (`*`) CORS origins, non-`https://` CORS origins, and `replace-with` placeholder secrets whenever `NODE_ENV=production`.

---

## 2. Backend API Deployment (`apps/api`)

### Prerequisites

- **Node.js** `>= 22.13.0` (`node: 24.x` recommended) & **pnpm** `12.3.4`
- **MongoDB Atlas** cluster (M0+ for initial staging; M10+ with automated backups and PrivateLink/IP allowlists for production)
- **Reverse Proxy / TLS Ingress** (Nginx, Caddy, Cloudflare, AWS ALB, Render, Fly.io, etc.) terminating HTTPS and forwarding requests to `API_PORT`

### Database Hardening Setup (MongoDB Atlas)

1. Create a dedicated database user with **`readWrite` permissions scoped strictly** to the TogetherTrack database (avoid cluster-wide `atlasAdmin`).
2. Restrict network access using Atlas IP Access Lists or VPC Peering / PrivateLink.
3. Require TLS in `MONGODB_URI` (`mongodb+srv://...` or `?tls=true`).
4. Ensure Atlas Encryption at Rest is enabled and snapshot backup downloads are limited to administrators.

### Required Production Environment Variables (`apps/api`)

| Variable                          | Production Setting                                    |
| --------------------------------- | ----------------------------------------------------- |
| `NODE_ENV`                        | `production`                                          |
| `API_PORT` / `API_HOST`           | `4000` / `0.0.0.0`                                    |
| `LOG_LEVEL`                       | `info` (or `warn`)                                    |
| `CORS_ALLOWED_ORIGINS`            | Exact `https://` dashboard origin(s), comma-separated |
| `MONGODB_URI`                     | Atlas SRV connection string with TLS enabled          |
| `JWT_ACCESS_SECRET`               | 96-char random hex secret                             |
| `JWT_REFRESH_SECRET`              | Separate 96-char random hex secret                    |
| `PAIRING_CODE_SECRET`             | Separate 96-char random hex secret                    |
| `TRUST_PROXY`                     | `true` if deployed behind 1 trusted reverse proxy     |
| `JWT_ACCESS_TTL_SECONDS`          | `900` (15 minutes)                                    |
| `JWT_REFRESH_TTL_SECONDS`         | `2592000` (30 days)                                   |
| `DEFAULT_USAGE_RETENTION_DAYS`    | `30` (1–365)                                          |
| `DEFAULT_LOCATION_RETENTION_DAYS` | `7` (1–90)                                            |
| `RATE_LIMIT_WINDOW_MS`            | `900000` (15 minutes)                                 |
| `RATE_LIMIT_MAX_REQUESTS`         | `100`                                                 |
| `AUTH_RATE_LIMIT_MAX_REQUESTS`    | `20`                                                  |

### Build, Verify & Start Commands

```bash
pnpm install --frozen-lockfile
pnpm --filter @togethertrack/shared-types build
pnpm --filter @togethertrack/shared-validation build
pnpm --filter @togethertrack/api build

# Start API server (connects to MongoDB, verifies all 8 collection indexes including TTL, runs retention cleanup)
pnpm --filter @togethertrack/api start
```

Verify liveness/readiness after startup:

```bash
curl -fsS https://<api-domain>/api/v1/health
```

Expected JSON includes `"status": "ok"` and `"database": "connected"` when MongoDB is reachable.

---

## 3. Web Dashboard Deployment (`apps/dashboard`)

### Architecture Note

All dashboard routes pass authentication checks via [src/proxy.ts](../apps/dashboard/src/proxy.ts) and communicate with `apps/api` through Next.js BFF handlers (`/api/session/*` and `/api/bff/[...path]`), storing tokens exclusively in `HttpOnly`, `SameSite=Lax`, `Secure` (in `NODE_ENV=production`) cookies.

### Required Production Environment Variables (`apps/dashboard`)

| Variable                   | Production Setting                                                          |
| -------------------------- | --------------------------------------------------------------------------- |
| `NODE_ENV`                 | `production` (required so cookies enforce `Secure` over HTTPS)              |
| `API_INTERNAL_BASE_URL`    | Server-to-server API base URL (`https://api.yourdomain.com/api/v1`)         |
| `NEXT_PUBLIC_API_BASE_URL` | Public HTTPS API URL (`https://api.yourdomain.com/api/v1`)                  |
| `NEXT_PUBLIC_MAP_TILE_URL` | Self-hosted or SLA-backed OpenStreetMap-compatible `https://` tile template |

### Build & Start Commands

```bash
pnpm install --frozen-lockfile
pnpm --filter @togethertrack/shared-types build
pnpm --filter @togethertrack/shared-validation build
pnpm --filter @togethertrack/dashboard build
pnpm --filter @togethertrack/dashboard start
```

Verify dashboard security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`) and HTTPS-only cookie flags before opening to users.

---

## 3A. Docker & Dokploy Deployment (`Dockerfile` & `docker-compose.yml`)

TogetherTrack includes a multi-stage [Dockerfile](../Dockerfile) and [docker-compose.yml](../docker-compose.yml) at the repository root:

- **Option A — Dokploy Docker Compose (Recommended):** Point Dokploy's Compose service to `docker-compose.yml`. It starts `mongo`, `api` (target `api`, port `4000`), and `dashboard` (target `dashboard`, port `3000`, talking to `http://api:4000/api/v1` internally). Configure two Traefik Domains in Dokploy:
  - `app.yourdomain.com` -> `dashboard` container port `3000` (HTTPS)
  - `api.yourdomain.com` -> `api` container port `4000` (HTTPS)
- **Option B — Single Dokploy Dockerfile Application:** If you point Dokploy directly to `./Dockerfile` without specifying a stage target, Docker builds the final `all-in-one` stage running both the API (`4000`) and Dashboard (`3000`) via [docker/start-all.mjs](../docker/start-all.mjs). In this mode, set `MONGODB_URI` to MongoDB Atlas or a Dokploy MongoDB Database service and route `3000` (plus `4000` for mobile clients).

---

## 4. Android Companion App Debug & Release Builds (`apps/mobile`)

### Required Android Toolchain

- **JDK 17** (`JAVA_HOME` set)
- **Android SDK** (`ANDROID_HOME` set) with:
  - Android SDK Platforms **36 / 37** (`compileSdkVersion = 37`, `targetSdkVersion = 36`, `minSdkVersion = 24`)
  - Android SDK Build-Tools `37.0.0`
  - Android NDK `27.1.12297006` (pinned in [apps/mobile/android/build.gradle](../apps/mobile/android/app/build.gradle))
  - Gradle **9.4.1** (or Android Studio Meerkat+)

### Gradle Wrapper Initialization (Fresh Checkout)

Gradle wrapper executables (`gradlew`, `gradlew.bat`, `gradle-wrapper.jar`) are intentionally not checked into version control. On an Android workstation with Gradle installed (or by opening `apps/mobile/android` in Android Studio):

```bash
cd apps/mobile/android
gradle wrapper --gradle-version 9.4.1
```

### Debug Build & Device Verification

1. Build shared workspace dependencies so TypeScript & Codegen resolve cleanly:

```bash
pnpm --filter @togethertrack/shared-types build
pnpm --filter @togethertrack/shared-validation build
pnpm --filter @togethertrack/mobile test
```

2. Run Kotlin JVM unit tests:

```bash
cd apps/mobile/android
./gradlew :app:testDebugUnitTest
```

3. Install & run debug APK on a USB-debugging physical Android device (Android 14–16 recommended):

```bash
pnpm --filter @togethertrack/mobile android
# Or build an unsigned debug APK directly:
cd apps/mobile/android && ./gradlew :app:assembleDebug
```

Note: `debug` builds enable `usesCleartextTraffic="true"` in `apps/mobile/android/app/build.gradle` only for local emulator/USB Metro & dev API testing (`http://10.0.2.2:4000` or `http://localhost:4000`).

### Release Build (Signed AAB / APK for Distribution)

1. Verify production security invariants in [build.gradle](../apps/mobile/android/app/build.gradle) and [AndroidManifest.xml](../apps/mobile/android/app/src/main/AndroidManifest.xml):
   - `release` build type enforces `manifestPlaceholders = [usesCleartextTraffic: "false"]`.
   - `UsageApiUploader.openValidatedJsonPostConnection` and `assertSecureApiBaseUrl` reject non-`https://` remote URLs.
   - `android:allowBackup="false"` disables ADB/cloud backup extraction of app storage.
   - ProGuard/R8 keep rules are maintained in [proguard-rules.pro](../apps/mobile/android/app/proguard-rules.pro) if `enableProguardInReleaseBuilds` is switched to `true`.
2. Generate an upload keystore **outside the repository** (never commit `.jks`/`.keystore` files or passwords):

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore togethertrack-upload.keystore -alias togethertrack-upload -keyalg RSA -keysize 2048 -validity 10000
```

3. Supply signing credentials securely via user-local `~/.gradle/gradle.properties` or Android Studio (**Build > Generate Signed App Bundle / APK**), then build the Android App Bundle (`.aab`) required for Google Play:

```bash
cd apps/mobile/android
./gradlew :app:bundleRelease
```

The signed AAB outputs to `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab`. Verify Play App Signing enrollment and test the production APK/AAB built against an `https://` API staging URL on a physical Android device prior to release.
