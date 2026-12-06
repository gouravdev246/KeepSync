# Instructions.md — AI Coding Agent Build Guide

## 1. Role

Act as a senior full-stack engineer and Android platform specialist. Build the consent-based phone activity-sharing product described in `PRD.md`.

Do not implement hidden surveillance, deceptive app behavior, permission bypasses, stealth persistence, or collection of private content from other apps. The app must clearly disclose collection, show sharing status, and let the device owner pause, revoke, and delete shared data.

## 2. Stack

- Mobile: React Native, TypeScript, Android-first
- Native Android integration: Kotlin module for `UsageStatsManager`
- Background usage sync: WorkManager through a carefully maintained native bridge/library
- Location: Android location APIs through a maintained React Native library or Kotlin implementation; use a foreground service for ongoing background location where required
- API: Node.js, Express, TypeScript
- Database: MongoDB Atlas + Mongoose
- Web dashboard: Next.js, TypeScript, Tailwind CSS, Recharts
- Auth: short-lived access tokens plus rotating refresh tokens; secure mobile token storage using Android Keystore-backed storage via a trusted library
- Validation: Zod or equivalent
- Testing: Jest/Vitest, Supertest, React Native testing tools, Android instrumentation tests where practical

Verify package compatibility, Android SDK requirements, and current platform policies before selecting libraries. Do not invent APIs or assume background execution is unrestricted.

## 3. Repository Layout

Use a monorepo unless there is a strong reason not to:

```text
togethertrack/
  apps/
    mobile/
    dashboard/
    api/
  packages/
    shared-types/
    shared-validation/
  docs/
    PRD.md
    Instructions.md
  .env.example
  README.md
```

Keep API, mobile, dashboard, and shared packages independently buildable. Use workspace tooling such as pnpm or npm workspaces and document the chosen setup.

## 4. Build Rules

1. Read `PRD.md` before coding and convert it into a task checklist.
2. Build in small, verifiable milestones; do not generate the entire app in one giant code dump.
3. At each milestone:
   - Explain files changed and design decisions briefly.
   - Implement complete working code, not pseudocode or TODO placeholders for core functionality.
   - Run lint, type-check, and relevant tests.
   - Fix errors before proceeding.
4. Use TypeScript strict mode and typed API contracts.
5. Keep secrets out of source control. Provide `.env.example` with dummy values only.
6. Never log passwords, access/refresh tokens, precise coordinates, or raw activity payloads.
7. Enforce authorization in backend services, not only in the UI.
8. Validate all incoming payloads and reject invalid timestamps, unknown scopes, oversized arrays, and malformed coordinates.
9. Use idempotent daily usage uploads and safe retry behavior.
10. Provide loading, empty, offline, stale-data, permission-denied, and error states.
11. Use accessible UI components and clear privacy copy.
12. Ask the user before making major product decisions not specified in the PRD; otherwise choose conservative defaults and document them.
13. Keep dependencies minimal and explain any native dependency.
14. Do not claim a feature works on real devices until it has been tested on a physical Android device.

## 5. Milestone Plan

### Milestone 0 — Requirements and Environment
- Confirm Android-first scope and minimum supported Android version.
- Check current Android `UsageStatsManager`, Usage Access settings flow, WorkManager, location permissions, foreground-service rules, and Play Store policy.
- Create repository, workspace configuration, formatting, linting, type-checking, and CI.
- Add README and `.env.example`.
- Deliver a short architecture diagram and task list before implementation.

### Milestone 1 — API Foundation
- Create Express app with modular routes/controllers/services/repositories.
- Add MongoDB connection, Mongoose models, indexes, centralized errors, request IDs, health endpoint, and structured logging.
- Add input validation, rate limiting, CORS allowlist, Helmet, and secure production configuration.
- Implement register/login/refresh/logout and password hashing.
- Add tests for auth, validation, rate limits, and token handling.

### Milestone 2 — Pairing and Consent
- Implement device registration and one-time expiring pairing code/QR flow.
- Store only a hash of pairing codes.
- Require authenticated viewer acceptance and device-owner confirmation.
- Add scope-based `DeviceShare` records and consent events.
- Implement revoke/unlink and test expired, reused, unauthorized, and revoked pairing cases.
- Ensure all device data endpoints verify device owner or active viewer share and scope.

### Milestone 3 — Dashboard Shell
- Build Next.js login, device list, overview, usage, location, and privacy/device settings pages.
- Use a typed API client and protected routes.
- Display data freshness and permission/scope states.
- Add responsive layout, accessible charts, empty/loading/error states.
- Do not show mock data as real data; label fixtures clearly in development.

### Milestone 4 — Android UsageStats Module
- Create a Kotlin native module that exposes:
  - Usage Access availability check
  - Intent/settings guidance to enable Usage Access
  - Query of usage statistics for a requested time range
  - Normalized app usage result with duration and timestamp
- Use Android-supported APIs only.
- Do not attempt to infer message content, keystrokes, or activity inside other apps.
- Handle unavailable, partial, and permission-revoked data.
- Write unit/instrumentation tests where feasible and manual test instructions for a real device.
- Add a React Native permission explanation and local data preview.

### Milestone 5 — Usage Sync
- Add a local queue/cache for summaries, with safe retry and deduplication.
- Upload on app open and opportunistically using WorkManager.
- Do not promise exact periodic execution; display last successful sync.
- Implement server upsert keyed by device and local date.
- Add dashboard daily/weekly summaries and app breakdown.
- Test offline retry, duplicate upload, timezone/date boundary, and unauthorized upload.

### Milestone 6 — Optional Location Sharing
- Implement a separate opt-in location setting.
- Request foreground permission first and background permission only if required and justified.
- Show a clear explanation before system permission prompts.
- Implement visible active status and required foreground-service notification with a stop action.
- Use conservative cadence and battery-aware behavior.
- Stop collection on user disable, permission revocation, logout, or device unlink.
- Upload coordinates with accuracy and timestamp; never label stale data as live.
- Add location history map, stale-data indicator, retention, and deletion.
- Test permission changes and background behavior on physical Android devices.

### Milestone 7 — Privacy and Hardening
- Implement viewer removal, owner revocation, data export/deletion, account deletion, retention jobs, and consent audit events.
- Add authorization tests for every data endpoint and sharing scope.
- Verify no sensitive data appears in logs or analytics.
- Review TLS, secrets, MongoDB access controls, backup protection, token rotation, and rate limits.
- Add threat model and security checklist to docs.

### Milestone 8 — Release and Documentation
- Provide Android debug/release build instructions.
- Provide backend and dashboard deployment instructions.
- Document required Android permissions and exact manual setup steps.
- Provide physical-device test checklist and known limitations.
- Review privacy notice and Google Play policy requirements before public release.

## 6. API Implementation Expectations

Use versioned endpoints under `/api/v1`. Keep controllers thin:

- Route: authentication and validation middleware
- Controller: request/response mapping
- Service: business rules and authorization
- Repository/model: database operations

Return a consistent response shape, for example:

```json
{
  "data": {},
  "error": null,
  "requestId": "..."
}
```

For errors:

```json
{
  "data": null,
  "error": {
    "code": "PERMISSION_SCOPE_REQUIRED",
    "message": "This viewer is not authorized to access this data."
  },
  "requestId": "..."
}
```

Never rely on a client-supplied `userId` to authorize access. Derive identity from the verified token and confirm active device-share permissions on the server.

## 7. Mobile Implementation Expectations

- Keep native Android code isolated behind a typed module interface.
- The app must explain why Usage Access and location permissions are needed.
- Do not try to silently open settings, auto-grant permissions, or circumvent user choices.
- Display:
  - What data categories are enabled
  - Who can view them
  - Last sync
  - Whether OS permissions are currently available
  - Pause sharing and unlink actions
- Store queued data locally only as long as needed for sync; protect sensitive local storage.
- Use WorkManager for deferrable work and a foreground service only for ongoing location functionality that needs it.
- Account for Doze, battery optimization, OEM background restrictions, and Android version differences.

## 8. Dashboard Implementation Expectations

- Use server-side authorization for all protected data.
- Do not cache location or activity data in public/shared browser storage.
- Clear user/device data from client caches on logout or unlink.
- Show timestamps and timezone clearly.
- Include a “last updated” label and stale-data warning.
- Provide confirmation steps for destructive actions.

## 9. Required Tests

### Backend
- Registration and login validation
- Refresh-token rotation and logout
- Pairing code expiration and one-time use
- Viewer access only to actively paired devices
- Scope enforcement for usage and location
- Revocation immediately blocks access
- Usage upsert idempotency
- Invalid coordinate and timestamp rejection
- Retention and deletion behavior

### Mobile
- Usage Access unavailable/available states
- Empty or partial usage results
- Consent toggles persist correctly
- Sharing stops when disabled
- Offline queue and retry
- Location permission denied/revoked states
- Stale sync status

### Dashboard
- Protected route behavior
- Empty/loading/error/stale states
- Device and scope filtering
- Revoked viewer cannot access data

## 10. Definition of Done

A milestone is complete only when:
- The code compiles and relevant tests pass.
- The implementation matches PRD requirements.
- Permission and consent flows are transparent.
- Backend authorization is tested.
- Setup and manual test steps are documented.
- Limitations are stated honestly.
- No core functionality is left as a placeholder without explicit approval.

## 11. How to Work with the Coding Agent

Start by asking the agent to:
1. Read `PRD.md` and `Instructions.md`.
2. Inspect the current repository (if one exists) before modifying it.
3. Propose the architecture, package choices, and milestone checklist.
4. Identify any current Android API or library details that need verification.
5. Implement **Milestone 0 only** and report the commands run and results.

Then proceed one milestone at a time. Do not ask the agent to build all milestones in one response. Review each milestone, run it locally, and then instruct it to continue.
