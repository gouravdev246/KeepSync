# TogetherTrack Security Threat Model & Hardening Checklist

This document captures the security review, trust boundaries, threats, and implemented controls for **TogetherTrack** under Milestone 7 (**Privacy and Hardening**).

---

## 1. Trust Boundaries & Data Classification

| Boundary                                                                            | Data / Assets Crossed                                                                                                    | Primary Controls                                                                                                                                          |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android Mobile App -> Express API** (`POST /usage-daily`, `/location`, `/auth/*`) | Bearer JWT access tokens, opaque refresh tokens, usage aggregates, GPS/coarse coordinates                                | TLS (`https://`, cleartext disabled in release builds via `usesCleartextTraffic=false`), strict payload Zod schemas, server clock/retention checks        |
| **Browser Dashboard <-> Next.js BFF** (`/api/session/*`, `/api/bff/[...path]`)      | `HttpOnly`, `SameSite=Lax`, `Secure` (prod) session cookies (`tt_access`, `tt_refresh`), rendered usage/location history | Server-side session resolution, allowlisted BFF route segments, `Cache-Control: no-store`, security response headers (`X-Frame-Options: DENY`, `nosniff`) |
| **Express API -> MongoDB Atlas** (`apps/api` repositories)                          | Argon2id password hashes, HMAC-SHA256 hashed refresh tokens & pairing codes, consent events, telemetry records           | Least-privilege DB credentials, unique + TTL indexes (`expiresAt`), Mongoose `strictQuery`, automated retention cleanup sweep                             |
| **On-Device Android Storage** (`SecureSyncVault`, `ConsentPreferencesStore`)        | Queued usage summaries, queued location points, access/refresh tokens, owner consent flags                               | `AndroidKeyStore` 256-bit `AES/GCM/NoPadding` vault encryption, `MODE_PRIVATE` preferences, `android:allowBackup="false"`, immediate purge on stop/unlink |

### Data Classification

- **Critical Secrets (never logged, never exported):** JWT signing secrets, `PAIRING_CODE_SECRET`, `passwordHash` (`select: false`), `tokenHash`, `codeHash`, encrypted vault keys, access & refresh tokens.
- **Sensitive User & Behavioral Data (strictly owner + explicitly authorized scope):** Fine/coarse coordinates (`latitude`, `longitude`, `accuracyMeters`), app package names (`apps`), pairing codes, user emails.
- **Audit Records:** `ConsentEvent` (`share_requested`, `share_confirmed`, `scopes_updated`, `share_revoked`, `device_unlinked`, `sharing_paused`, `sharing_resumed`, `retention_updated`, `data_deleted`, `data_exported`), retained without secrets or telemetry payloads.

---

## 2. Threat Matrix & Implemented Mitigations

| Threat                                                       | Attack Vector                                                                     | Implemented Mitigation                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unauthorized Viewer Access / Privilege Escalation (IDOR)** | Client sends another `deviceId` or requests unshared telemetry category           | Every route enforces `authenticate` + `DeviceAuthorizationService` (`assertOwnerAccess` or active `DeviceShare` with matching scope `usage`/`location`). Client `userId` is never trusted.                                                                                                                                          |
| **Viewer Resumes Sharing or Extends Own Scopes**             | Viewer attempts `PATCH /devices/:id` or `PATCH /shares/:id`                       | Owner-only checks (`403`) on all device config, pairing code, share confirmation, retention, export, and deletion endpoints; pending/revoked shares blocked immediately.                                                                                                                                                            |
| **Refresh Token Theft & Replay**                             | Stolen opaque refresh token replayed after legitimate rotation                    | `TokenService` HMAC-SHA256 hashes stored tokens; `AuthService.refresh` uses atomic rotation (`markRotatedAtomically`) and revokes the entire token family upon reuse detection.                                                                                                                                                     |
| **Brute-Force Auth, Pairing, or Export Abuse**               | Automated credential stuffing, pairing-code guessing, or export floods            | Dedicated strict rate limiter (`AUTH_RATE_LIMIT_MAX_REQUESTS`) on `/auth/*`, pairing endpoints, `GET /export`, and `DELETE /account`, backed by 10-char high-entropy expiring single-use pairing codes.                                                                                                                             |
| **Coordinate, App-List, or Token Leakage in Logs**           | Request body, error stacks, or debug payloads logged in plain text                | Pino redaction (`REDACTED_LOG_PATHS`) strips credentials, headers, `apps`, `points`, `summaries`, coordinates, and emails; `errorHandler` logs only `errorName` on unhandled exceptions (`no raw external message strings`); mobile/dashboard omit `console.log`/`Log` telemetry dumps and browser `localStorage`/`sessionStorage`. |
| **Cleartext Network Interception & Weak Prod Secrets**       | Insecure `http://` base URLs, wildcard CORS `*`, or template `.env` keys          | `env.ts` blocks wildcard CORS, enforces `https://` CORS in production, and blocks `replace-with` placeholder secrets; Android release sets `usesCleartextTraffic="false"` and `UsageApiUploader` / `assertSecureApiBaseUrl` require `https://` for non-local hosts.                                                                 |
| **Android Backup / Device Storage Extraction**               | `adb backup` or cloud backup extracting queued telemetry or JWTs                  | `AndroidManifest.xml` sets `android:allowBackup="false"`; tokens and offline queues sit inside `AndroidKeyStore` AES-GCM files deleted immediately on upload, disable, pause, or unlink.                                                                                                                                            |
| **Over-Retention & Orphaned Data After Departure**           | Stale location/usage data lingers after policy window or account exit             | Per-device retention bounds (`1–365d` usage, `1–90d` location) with immediate truncation when shortened, MongoDB TTL indexes (`expiresAt`), hourly `RetentionCleanupService`, and cascading password-verified `DELETE /api/v1/account`.                                                                                             |
| **CSRF / Open Redirect / BFF SSRF**                          | Malicious cross-site calls, `?next=https://evil`, or `/api/bff/..` path traversal | Dashboard cookies use `HttpOnly` + `SameSite=Lax` + `Secure` (prod); `sanitizeRedirectPath` restricts redirects to relative paths; `isAllowedBffSegments` strictly allowlists top segments and blocks `..`/`.`; `DELETE /api/session/account` requires current password re-authentication and clears cookies.                       |

---

## 3. Infrastructure & Operational Hardening Review

- **TLS & Transport:** Terminate public API and Dashboard traffic exclusively behind TLS 1.2+/1.3 ingress in production with HTTP->HTTPS redirects and HSTS (`maxAge: 31536000`). Enable `TRUST_PROXY=true` only when running behind a trusted reverse proxy so `express-rate-limit` inspects client IPs accurately.
- **Secrets Management:** Generate independent 48-byte random secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PAIRING_CODE_SECRET`) stored only in platform secret managers or untracked host environment configs (never in `.env.example` or git).
- **MongoDB Atlas Access Controls & Encryption:**
  - Create a dedicated least-privilege database user scoped strictly to the TogetherTrack database (`readWrite`).
  - Enable IP Access Lists / PrivateLink peering between API runtime and MongoDB Atlas; enforce TLS on `MONGODB_URI` (`mongodb+srv://` / `tls=true`).
  - Keep Atlas encryption-at-rest enabled (plus customer-managed KMS keys where supported) and restrict snapshot/backup download permissions to security-authorized administrators only.
  - Note: Account deletion and retention sweeps remove active/expired documents from primary collections; encrypted backups age out per the infrastructure backup retention schedule rather than historical snapshot rewriting.

---

## 4. Security Verification Checklist

- [x] **Authentication & Session Lifecycle:** Argon2id (`memoryCost >= 19456`, default `65536`), HS256 JWT issuer/audience verification (`15m` access TTL), HMAC-hashed rotating refresh tokens with reuse-family revocation, immediate `401` invalidation after account deletion.
- [x] **Full Authorization Matrix Tested:** All device, pairing, share, usage, location, retention, export, and account routes verified against unauthenticated, owner, scoped viewer, unscoped viewer, pending, revoked, stranger, and unlinked states ([privacy-hardening.integration.test.ts](../apps/api/test/privacy-hardening.integration.test.ts)).
- [x] **Zero Sensitive Telemetry/Secret Logging Verified:** Pino log stream capture tested for absence of tokens, passwords, emails, coordinates, and package names across upload, export, and deletion flows.
- [x] **Data Minimization, Export & Deletion Verified:** Owner delete controls for usage (`DELETE /usage-daily`), location (`DELETE /location-history`), combined device data (`DELETE /data`), owner/viewer non-secret JSON exports (`/devices/:id/export`, `/account/export`), and password-confirmed cascading `DELETE /api/v1/account`.
- [x] **Retention Enforcement:** Server startup ensures all 8 Mongoose collection indexes (including TTL `expiresAt`), hourly `RetentionCleanupService` sweeps expired docs deterministically, and shortening per-device retention immediately truncates older rows.
- [x] **Browser & Android Platform Controls:** Next.js response security headers (`nosniff`, `DENY`, `Permissions-Policy`, `no-store` on protected routes), zero telemetry in `localStorage`/`sessionStorage`, `android:allowBackup="false"`, `usesCleartextTraffic="false"` in Android release, and `AndroidKeyStore` AES-GCM vault encryption.
