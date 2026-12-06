# PRD.md — Consent-Based Phone Activity Sharing

## 1. Product Overview

**Working name:** TogetherTrack  
**Product type:** Android-first, consent-based activity-sharing companion app  
**Purpose:** Let a device owner voluntarily share selected phone activity summaries and location with an explicitly authorized viewer, through a secure web dashboard.

The mobile app may include a chat or companion feature, but activity collection and sharing must be clearly disclosed in onboarding and remain visible and controllable. It must not impersonate an unrelated app, hide tracking, evade OS permission prompts, or secretly collect data.

## 2. Product Goals

- Provide an understandable, opt-in way to share daily screen-time and app-usage summaries.
- Support optional location sharing with clear controls and visible status.
- Show shared information in a responsive dashboard for an authorized viewer.
- Minimize data collection, transmission, retention, and battery impact.
- Make consent revocable and provide data deletion/export controls.
- Build an Android MVP with a clean architecture that can be extended later.

## 3. Non-Goals

- Hidden surveillance, stealth mode, or disguising tracking as an unrelated app.
- Capturing message contents, keystrokes, passwords, calls, photos, or notification contents.
- Bypassing Android permissions, background restrictions, or device security.
- Guaranteeing uninterrupted, real-time background tracking under all Android battery/OS conditions.
- Full iOS parity in the MVP.
- Using accessibility services to monitor unrelated app content.

## 4. Users and Roles

### Device Owner / Sharer
- Installs and signs into the Android app.
- Reviews what data is collected and who can access it.
- Grants Android permissions manually through system prompts/settings.
- Chooses which data categories to share.
- Can pause sharing, revoke access, inspect sync status, and delete shared history.

### Authorized Viewer
- Signs into the web dashboard.
- Can view only devices explicitly linked to their account by the device owner.
- Can view permitted summaries and location history.
- Cannot change device permissions or silently re-enable sharing.

## 5. MVP Feature Requirements

### 5.1 Account and Device Pairing
- Email/password registration and login.
- Secure password hashing using Argon2id or bcrypt with suitable parameters.
- Device owner initiates pairing by generating a short-lived pairing code or QR code.
- Viewer must authenticate and accept pairing; device owner confirms the viewer and selected data scopes.
- Pairing codes expire and are single-use.
- Provide device unlink and viewer removal actions.

### 5.2 Transparent Consent and Permissions
- First-run disclosure screen explains each data category, purpose, frequency, and viewer.
- Separate toggles for:
  - Screen-time/app-usage summaries
  - Location sharing
- Explain Android system permissions before opening settings or permission dialogs.
- App displays a persistent, clear sharing status inside the app.
- Location foreground service must show an Android foreground-service notification while active, as required by platform policy.
- Sharing is off by default until the user explicitly enables it.
- Permission denial or revocation must degrade gracefully; never repeatedly pressure the user.
- Consent changes are logged with timestamp and scope.

### 5.3 Screen-Time and App-Usage Summary (Android)
- Use Android `UsageStatsManager` through a native Kotlin module.
- Explain and request the Android Usage Access permission; user enables it in system Settings.
- Collect aggregate usage duration and app identifiers for a selected time window.
- MVP sync cadence: on app open and opportunistically via scheduled background work (WorkManager); do not promise exact intervals.
- Avoid collecting app screen contents or user activity within apps.
- Show local preview before sharing.
- Include data freshness and permission state.
- Handle missing, partial, or unavailable stats accurately.

### 5.4 Location Sharing (Optional)
- Use Android location APIs via a maintained React Native library or native Kotlin implementation.
- Request foreground location first; request background location only if a clearly explained MVP requirement justifies it and Android policy allows it.
- Provide a dedicated enable/disable control and clear status.
- Location sharing should use a conservative configurable cadence, e.g. 15–30 minutes when permitted, with adaptive/battery-aware behavior.
- Use a foreground service for ongoing location tracking when required, with a visible persistent notification and stop action.
- Store timestamp, coordinates, and accuracy; do not infer or label places without explicit product scope.
- Show last-known location and timestamp, not “live” if stale.
- Pause on permission revocation, logout, unlinking, or user disable.

### 5.5 Dashboard
- Responsive Next.js dashboard.
- Overview cards:
  - Screen time for selected day
  - Top apps
  - Last successful sync
  - Location sharing state and last update
- Screen-time page with daily/weekly charts and app breakdown.
- Location page with map markers/history only for permitted retention window.
- Device page showing permissions, sync health, and sharing scopes.
- Empty, loading, error, stale-data, and permission-unavailable states.
- Viewer can request unlinking but cannot force the sharer to enable or resume sharing.

### 5.6 Privacy and Data Controls
- Data is private by default and only accessible to paired viewer(s).
- Sharer can revoke a viewer at any time.
- Sharer can delete activity and location history.
- Provide retention setting; MVP default suggestion: usage summaries 30 days, location history 7 days.
- Provide account deletion workflow.
- Avoid logging coordinates, tokens, or sensitive activity payloads in application logs.
- HTTPS in production.
- Encrypt secrets at rest where supported; protect backups and database access.
- Minimize stored fields and use server-side authorization on every endpoint.

## 6. Functional Requirements

- FR-01: User can register, login, logout, and refresh session securely.
- FR-02: Device owner can pair with a viewer using an expiring code/QR.
- FR-03: Device owner explicitly selects sharing categories.
- FR-04: Mobile app can read Android usage summaries only after Usage Access is granted.
- FR-05: Mobile app can upload usage summaries with timestamps and device identity.
- FR-06: Location collection is off by default and can be enabled/disabled by the owner.
- FR-07: Viewer dashboard displays only authorized shared data.
- FR-08: Viewer cannot access unpaired devices or unshared categories.
- FR-09: Owner can revoke a viewer and stop future data uploads immediately.
- FR-10: Owner can request deletion of stored data.
- FR-11: Dashboard clearly indicates stale or unavailable data.
- FR-12: Sync retries safely without duplicating records.
- FR-13: Backend validates payloads, timestamps, device ownership, and scope.
- FR-14: System records consent scope changes and pairing/revocation events, without recording unnecessary sensitive details.

## 7. Suggested Data Model

### User
- `_id`
- `email` (unique, normalized)
- `passwordHash`
- `role` (sharer/viewer; users may have both roles)
- `createdAt`
- `deletedAt` (optional)

### Device
- `_id`
- `ownerUserId`
- `platform` (`android`)
- `deviceLabel`
- `appVersion`
- `lastSeenAt`
- `createdAt`
- `unlinkedAt` (optional)

### DeviceShare
- `_id`
- `deviceId`
- `viewerUserId`
- `scopes` (`usage`, `location`)
- `status` (`active`, `revoked`)
- `consentedAt`
- `revokedAt` (optional)

### ConsentEvent
- `_id`
- `deviceId`
- `actorUserId`
- `eventType`
- `scopes`
- `createdAt`

### UsageDaily
- `_id`
- `deviceId`
- `localDate` (ISO date)
- `timezone`
- `totalForegroundMinutes`
- `apps`: array of `{ packageName, displayName, foregroundMinutes }`
- `collectedAt`
- `uploadedAt`
- Unique index: `(deviceId, localDate)`

### LocationPoint
- `_id`
- `deviceId`
- `latitude`
- `longitude`
- `accuracyMeters`
- `recordedAt`
- `uploadedAt`
- TTL index according to retention policy

### PairingCode
- `_id`
- `deviceId`
- `codeHash`
- `expiresAt`
- `usedAt`
- TTL index on `expiresAt`

## 8. API Outline

All protected routes require authentication and server-side authorization.

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `POST /api/v1/devices`
- `GET /api/v1/devices`
- `POST /api/v1/devices/:deviceId/pairing-codes`
- `POST /api/v1/pairing/accept`
- `GET /api/v1/devices/:deviceId/shares`
- `PATCH /api/v1/devices/:deviceId/shares/:shareId`
- `DELETE /api/v1/devices/:deviceId/shares/:shareId`
- `POST /api/v1/devices/:deviceId/usage-daily`
- `GET /api/v1/devices/:deviceId/usage-daily`
- `POST /api/v1/devices/:deviceId/location`
- `GET /api/v1/devices/:deviceId/location-history`
- `GET /api/v1/dashboard/summary`
- `DELETE /api/v1/devices/:deviceId/data`
- `DELETE /api/v1/account`

Use pagination, date filters, rate limiting, request validation, idempotency keys where appropriate, and consistent error responses.

## 9. Non-Functional Requirements

- Security: OWASP-aligned API practices, least privilege, strict authorization, secure session handling.
- Reliability: retries with exponential backoff and idempotent daily usage uploads.
- Performance: dashboard summary should normally respond within 500 ms for modest MVP datasets.
- Battery: scheduled usage sync and adaptive location collection; avoid unnecessary wakeups.
- Accessibility: readable contrast, screen-reader labels, and clear permission explanations.
- Maintainability: TypeScript across JS projects, modular services, tests, linting, and documented environment variables.
- Observability: health endpoint, structured logs, metrics without sensitive payloads.
- Compliance: privacy notice, consent records, deletion and retention behavior, and review of applicable local law and Google Play policies before release.

## 10. Acceptance Criteria

- A device owner can create an account and pair one authorized viewer.
- Sharing remains disabled until explicitly enabled.
- Usage data is unavailable when Android Usage Access is not granted and the UI explains why.
- A daily usage summary can be previewed locally and uploaded successfully.
- Location is not collected when its toggle is off or permission is unavailable.
- Active background location use is clearly indicated by Android and the app.
- The viewer can see only data for the paired device and enabled scopes.
- Unpairing/revocation blocks subsequent viewer access and future sharing.
- Owner can delete stored activity and location data.
- App handles offline state, stale data, missing permissions, and API errors.
- Automated tests cover authorization, pairing expiration, scope enforcement, and data deletion.

## 11. MVP Build Phases

1. Repository setup, auth, roles, and API conventions.
2. Device registration, pairing, and consent scopes.
3. Dashboard shell and device status.
4. Kotlin UsageStats module and local usage preview.
5. Usage upload, storage, and dashboard charts.
6. Optional location sharing with visible controls and foreground-service requirements.
7. Privacy controls, retention, deletion, and audit events.
8. Testing, security review, Android device testing, and deployment.

## 12. Open Questions

- Minimum Android version and target SDK?
- Is location sharing required for MVP or a later opt-in phase?
- Should the sharer choose multiple viewers?
- What retention periods should be configurable?
- Should the app include chat, or should chat be a separate feature?
- Which map provider and deployment platform will be used?
