import { Writable } from 'node:stream';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import { connectToDatabase, disconnectFromDatabase } from '../src/db/connection.js';
import { createLogger } from '../src/lib/logger.js';
import { ConsentEventModel } from '../src/models/consentEvent.model.js';
import { DeviceModel } from '../src/models/device.model.js';
import { DeviceShareModel } from '../src/models/deviceShare.model.js';
import { LocationPointModel } from '../src/models/locationPoint.model.js';
import { PairingCodeModel } from '../src/models/pairingCode.model.js';
import { RefreshTokenModel } from '../src/models/refreshToken.model.js';
import { UsageDailyModel } from '../src/models/usageDaily.model.js';
import { UserModel } from '../src/models/user.model.js';
import { LocationPointRepository } from '../src/repositories/locationPoint.repository.js';
import { PairingCodeRepository } from '../src/repositories/pairingCode.repository.js';
import { RefreshTokenRepository } from '../src/repositories/refreshToken.repository.js';
import { UsageDailyRepository } from '../src/repositories/usageDaily.repository.js';
import { RetentionCleanupService } from '../src/services/retention.service.js';

const TEST_PASSWORD = 'StrongPrivacyPassword2026!';

function createTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    host: '127.0.0.1',
    logLevel: 'info',
    trustProxy: false,
    corsAllowedOrigins: ['http://localhost:3000'],
    mongodbUri: 'mongodb://127.0.0.1:27017/unused',
    jwtAccessSecret: 'privacy-test-access-secret-minimum-32-chars-12',
    jwtRefreshSecret: 'privacy-test-refresh-secret-minimum-32-chars-34',
    pairingCodeSecret: 'privacy-test-code-secret-minimum-32-chars-56',
    jwtAccessTtlSeconds: 900,
    jwtRefreshTtlSeconds: 3600,
    pairingCodeTtlSeconds: 600,
    defaultUsageRetentionDays: 30,
    defaultLocationRetentionDays: 7,
    maxViewersPerDevice: 5,
    rateLimitWindowMs: 60_000,
    rateLimitMaxRequests: 500,
    authRateLimitMaxRequests: 200,
    argon2MemoryCost: 19_456,
    ...overrides,
  };
}

interface TestActor {
  userId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

async function registerActor(
  app: ReturnType<typeof createApp>,
  email: string,
  roles: readonly ('sharer' | 'viewer')[],
): Promise<TestActor> {
  const res = await request(app).post('/api/v1/auth/register').send({
    email,
    password: TEST_PASSWORD,
    roles,
  });
  expect(res.status).toBe(201);
  return {
    userId: res.body.data.user.id as string,
    email,
    accessToken: res.body.data.tokens.accessToken as string,
    refreshToken: res.body.data.tokens.refreshToken as string,
  };
}

async function pairViewerWithScopes(
  app: ReturnType<typeof createApp>,
  deviceId: string,
  ownerToken: string,
  viewerToken: string,
  scopes?: readonly ('usage' | 'location')[],
): Promise<{ shareId: string }> {
  const codeRes = await request(app)
    .post(`/api/v1/devices/${deviceId}/pairing-codes`)
    .set('Authorization', `Bearer ${ownerToken}`);
  expect(codeRes.status).toBe(201);

  const acceptRes = await request(app)
    .post('/api/v1/pairing/accept')
    .set('Authorization', `Bearer ${viewerToken}`)
    .send({ code: codeRes.body.data.pairingCode });
  expect(acceptRes.status).toBe(200);

  const shareId = acceptRes.body.data.share.id as string;

  if (scopes !== undefined) {
    const confirmRes = await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'active', scopes: [...scopes] });
    expect(confirmRes.status).toBe(200);
  }

  return { shareId };
}

describe('Milestone 7 Privacy, Authorization Matrix & Hardening Integration', () => {
  let mongod: MongoMemoryServer | undefined;
  let capturedLogs: string[];
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectToDatabase(mongod.getUri());
    await Promise.all([
      UserModel.createIndexes(),
      RefreshTokenModel.createIndexes(),
      DeviceModel.createIndexes(),
      PairingCodeModel.createIndexes(),
      DeviceShareModel.createIndexes(),
      ConsentEventModel.createIndexes(),
      UsageDailyModel.createIndexes(),
      LocationPointModel.createIndexes(),
    ]);
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await mongod?.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      RefreshTokenModel.deleteMany({}),
      DeviceModel.deleteMany({}),
      PairingCodeModel.deleteMany({}),
      DeviceShareModel.deleteMany({}),
      ConsentEventModel.deleteMany({}),
      UsageDailyModel.deleteMany({}),
      LocationPointModel.deleteMany({}),
    ]);

    capturedLogs = [];
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        capturedLogs.push(chunk.toString());
        callback();
      },
    });
    const logger = createLogger({ level: 'info', destination: sink });
    app = createApp({ config: createTestConfig(), logger });
  });

  it('enforces server-side authorization matrix across every device, telemetry, export, and deletion endpoint', async () => {
    const owner = await registerActor(app, 'matrix-owner@example.com', ['sharer']);
    const usageViewer = await registerActor(app, 'matrix-usage@example.com', ['viewer']);
    const locationViewer = await registerActor(app, 'matrix-location@example.com', ['viewer']);
    const emptyScopeViewer = await registerActor(app, 'matrix-empty@example.com', ['viewer']);
    const pendingViewer = await registerActor(app, 'matrix-pending@example.com', ['viewer']);
    const revokedViewer = await registerActor(app, 'matrix-revoked@example.com', ['viewer']);
    const stranger = await registerActor(app, 'matrix-stranger@example.com', ['sharer', 'viewer']);

    const createDevice = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Matrix Pixel', appVersion: '0.1.0' });
    expect(createDevice.status).toBe(201);
    const deviceId = createDevice.body.data.device.id as string;

    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ enabledScopes: ['usage', 'location'] });

    const { shareId: usageShareId } = await pairViewerWithScopes(
      app,
      deviceId,
      owner.accessToken,
      usageViewer.accessToken,
      ['usage'],
    );
    await pairViewerWithScopes(app, deviceId, owner.accessToken, locationViewer.accessToken, [
      'location',
    ]);
    await pairViewerWithScopes(app, deviceId, owner.accessToken, emptyScopeViewer.accessToken, []);
    await pairViewerWithScopes(app, deviceId, owner.accessToken, pendingViewer.accessToken);
    const { shareId: revokedShareId } = await pairViewerWithScopes(
      app,
      deviceId,
      owner.accessToken,
      revokedViewer.accessToken,
      ['usage', 'location'],
    );
    const revokeRes = await request(app)
      .delete(`/api/v1/devices/${deviceId}/shares/${revokedShareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(revokeRes.status).toBe(200);

    // Seed sample usage & location telemetry
    const recentIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const localDate = recentIso.slice(0, 10);
    await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate,
        timezone: 'UTC',
        totalForegroundMinutes: 40,
        apps: [{ packageName: 'com.secret.bank', displayName: 'Bank', foregroundMinutes: 40 }],
        collectedAt: recentIso,
      });
    await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.7749,
        longitude: -122.4194,
        accuracyMeters: 12,
        recordedAt: recentIso,
      });

    // 1. Unauthenticated requests must receive 401 across all protected routes
    const unauthenticatedCalls = [
      request(app).get('/api/v1/devices'),
      request(app)
        .post('/api/v1/devices')
        .send({ platform: 'android', deviceLabel: 'X', appVersion: '1' }),
      request(app).get(`/api/v1/devices/${deviceId}`),
      request(app).patch(`/api/v1/devices/${deviceId}`).send({ sharingPaused: true }),
      request(app).delete(`/api/v1/devices/${deviceId}`),
      request(app).get(`/api/v1/devices/${deviceId}/consent-events`),
      request(app).post(`/api/v1/devices/${deviceId}/pairing-codes`),
      request(app).get(`/api/v1/devices/${deviceId}/shares`),
      request(app).patch(`/api/v1/devices/${deviceId}/shares/${usageShareId}`).send({ scopes: [] }),
      request(app).delete(`/api/v1/devices/${deviceId}/shares/${usageShareId}`),
      request(app).get(`/api/v1/devices/${deviceId}/usage-daily`),
      request(app).delete(`/api/v1/devices/${deviceId}/usage-daily`),
      request(app).get(`/api/v1/devices/${deviceId}/location-history`),
      request(app).delete(`/api/v1/devices/${deviceId}/location-history`),
      request(app).delete(`/api/v1/devices/${deviceId}/data`),
      request(app).get(`/api/v1/devices/${deviceId}/export`),
      request(app).get('/api/v1/account/export'),
      request(app).delete('/api/v1/account').send({ password: TEST_PASSWORD }),
    ];
    for (const call of unauthenticatedCalls) {
      const res = await call;
      expect(res.status).toBe(401);
    }

    // 2. Security headers on authenticated API responses
    const ownerDeviceRes = await request(app)
      .get(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerDeviceRes.status).toBe(200);
    expect(ownerDeviceRes.headers['cache-control']).toBe('no-store');
    expect(ownerDeviceRes.headers['referrer-policy']).toBe('no-referrer');
    expect(ownerDeviceRes.headers['x-content-type-options']).toBe('nosniff');

    // 3. Owner-only admin/privacy endpoints must reject ALL viewers & strangers with 403
    const nonOwners = [
      usageViewer,
      locationViewer,
      emptyScopeViewer,
      pendingViewer,
      revokedViewer,
      stranger,
    ];
    for (const actor of nonOwners) {
      const authHeader = `Bearer ${actor.accessToken}`;
      expect(
        (
          await request(app)
            .patch(`/api/v1/devices/${deviceId}`)
            .set('Authorization', authHeader)
            .send({ sharingPaused: true })
        ).status,
      ).toBe(403);
      expect(
        (await request(app).delete(`/api/v1/devices/${deviceId}`).set('Authorization', authHeader))
          .status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/devices/${deviceId}/consent-events`)
            .set('Authorization', authHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/devices/${deviceId}/pairing-codes`)
            .set('Authorization', authHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/devices/${deviceId}/shares`)
            .set('Authorization', authHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/devices/${deviceId}/shares/${usageShareId}`)
            .set('Authorization', authHeader)
            .send({ scopes: ['usage', 'location'] })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/devices/${deviceId}/usage-daily`)
            .set('Authorization', authHeader)
            .send({
              localDate,
              timezone: 'UTC',
              totalForegroundMinutes: 10,
              apps: [],
              collectedAt: recentIso,
            })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/v1/devices/${deviceId}/usage-daily`)
            .set('Authorization', authHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/devices/${deviceId}/location`)
            .set('Authorization', authHeader)
            .send({
              latitude: 37.77,
              longitude: -122.41,
              accuracyMeters: 10,
              recordedAt: recentIso,
            })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/v1/devices/${deviceId}/location-history`)
            .set('Authorization', authHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/v1/devices/${deviceId}/data`)
            .set('Authorization', authHeader)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/devices/${deviceId}/export`)
            .set('Authorization', authHeader)
        ).status,
      ).toBe(403);
    }

    // Viewer cannot revoke another viewer's share
    const crossShareRevoke = await request(app)
      .delete(`/api/v1/devices/${deviceId}/shares/${usageShareId}`)
      .set('Authorization', `Bearer ${locationViewer.accessToken}`);
    expect(crossShareRevoke.status).toBe(403);

    // 4. Scoped read matrix across usage-daily and location-history
    expect(
      (
        await request(app)
          .get(`/api/v1/devices/${deviceId}/usage-daily`)
          .set('Authorization', `Bearer ${usageViewer.accessToken}`)
      ).status,
    ).toBe(200);
    const usageDeniedLocation = await request(app)
      .get(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${usageViewer.accessToken}`);
    expect(usageDeniedLocation.status).toBe(403);
    expect(usageDeniedLocation.body.error.code).toBe('PERMISSION_SCOPE_REQUIRED');

    expect(
      (
        await request(app)
          .get(`/api/v1/devices/${deviceId}/location-history`)
          .set('Authorization', `Bearer ${locationViewer.accessToken}`)
      ).status,
    ).toBe(200);
    const locDeniedUsage = await request(app)
      .get(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${locationViewer.accessToken}`);
    expect(locDeniedUsage.status).toBe(403);
    expect(locDeniedUsage.body.error.code).toBe('PERMISSION_SCOPE_REQUIRED');

    for (const deniedReadActor of [emptyScopeViewer, pendingViewer, revokedViewer, stranger]) {
      const h = `Bearer ${deniedReadActor.accessToken}`;
      expect(
        (await request(app).get(`/api/v1/devices/${deviceId}/usage-daily`).set('Authorization', h))
          .status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/devices/${deviceId}/location-history`)
            .set('Authorization', h)
        ).status,
      ).toBe(403);
    }

    // 5. Device unlink blocks both owner and active viewers
    const unlinkRes = await request(app)
      .delete(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(unlinkRes.status).toBe(200);

    expect(
      (
        await request(app)
          .get(`/api/v1/devices/${deviceId}/export`)
          .set('Authorization', `Bearer ${owner.accessToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/v1/devices/${deviceId}/data`)
          .set('Authorization', `Bearer ${owner.accessToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/devices/${deviceId}/usage-daily`)
          .set('Authorization', `Bearer ${usageViewer.accessToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/devices/${deviceId}/location-history`)
          .set('Authorization', `Bearer ${locationViewer.accessToken}`)
      ).status,
    ).toBe(403);
  });

  it('supports configurable per-device retention truncation, retention cleanup jobs, data export/deletion, and log redaction', async () => {
    const owner = await registerActor(app, 'retention-owner@example.com', ['sharer']);
    const devRes = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Retention Phone', appVersion: '0.1.0' });
    const deviceId = devRes.body.data.device.id as string;

    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ enabledScopes: ['usage', 'location'] });

    const nowMs = Date.now();
    const tenDaysAgo = new Date(nowMs - 10 * 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(nowMs - 2 * 24 * 60 * 60 * 1000);
    const fiveDaysAgo = new Date(nowMs - 5 * 24 * 60 * 60 * 1000);
    const oneHourAgo = new Date(nowMs - 60 * 60 * 1000);

    await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: tenDaysAgo.toISOString().slice(0, 10),
        timezone: 'UTC',
        totalForegroundMinutes: 120,
        apps: [{ packageName: 'com.secret.bank', displayName: 'Bank', foregroundMinutes: 120 }],
        collectedAt: tenDaysAgo.toISOString(),
      });
    await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: twoDaysAgo.toISOString().slice(0, 10),
        timezone: 'UTC',
        totalForegroundMinutes: 45,
        apps: [{ packageName: 'com.example.notes', displayName: 'Notes', foregroundMinutes: 45 }],
        collectedAt: twoDaysAgo.toISOString(),
      });

    await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.7749,
        longitude: -122.4194,
        accuracyMeters: 20,
        recordedAt: fiveDaysAgo.toISOString(),
      });
    await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.7811,
        longitude: -122.4112,
        accuracyMeters: 14,
        recordedAt: oneHourAgo.toISOString(),
      });

    // Shrink retention windows -> older usage (10d) and location (5d) must be truncated immediately
    const updateRetentionRes = await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ usageRetentionDays: 5, locationRetentionDays: 2 });
    expect(updateRetentionRes.status).toBe(200);
    expect(updateRetentionRes.body.data.device.usageRetentionDays).toBe(5);
    expect(updateRetentionRes.body.data.device.locationRetentionDays).toBe(2);

    const remainingUsage = await request(app)
      .get(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(remainingUsage.status).toBe(200);
    expect(remainingUsage.body.data.retentionDays).toBe(5);
    expect(remainingUsage.body.data.summaries).toHaveLength(1);
    expect(remainingUsage.body.data.summaries[0].localDate).toBe(
      twoDaysAgo.toISOString().slice(0, 10),
    );

    const remainingLocations = await request(app)
      .get(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(remainingLocations.status).toBe(200);
    expect(remainingLocations.body.data.retentionDays).toBe(2);
    expect(remainingLocations.body.data.points).toHaveLength(1);

    // Export single device bundle and confirm zero secrets/hashes + consent audit record
    const deviceExport = await request(app)
      .get(`/api/v1/devices/${deviceId}/export`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(deviceExport.status).toBe(200);
    expect(deviceExport.body.data.device.id).toBe(deviceId);
    expect(deviceExport.body.data.usageDaily).toHaveLength(1);
    expect(deviceExport.body.data.locationHistory).toHaveLength(1);
    const exportedJson = JSON.stringify(deviceExport.body.data);
    expect(exportedJson).not.toContain('passwordHash');
    expect(exportedJson).not.toContain('tokenHash');
    expect(exportedJson).not.toContain('codeHash');

    // Deterministic retention cleanup sweep removes documents once future expiresAt passes
    const cleanupService = new RetentionCleanupService({
      usageDailyRepository: new UsageDailyRepository(),
      locationPointRepository: new LocationPointRepository(),
      pairingCodeRepository: new PairingCodeRepository(),
      refreshTokenRepository: new RefreshTokenRepository(),
    });
    const farFuture = new Date(nowMs + 10 * 24 * 60 * 60 * 1000);
    const swept = await cleanupService.runCleanup(farFuture);
    expect(swept.deletedUsageCount).toBe(1);
    expect(swept.deletedLocationCount).toBe(1);
    expect(swept.deletedRefreshTokensCount).toBe(1);

    // Re-seed telemetry to verify DELETE /usage-daily and DELETE /data endpoints
    await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: twoDaysAgo.toISOString().slice(0, 10),
        timezone: 'UTC',
        totalForegroundMinutes: 30,
        apps: [{ packageName: 'com.example.notes', displayName: 'Notes', foregroundMinutes: 30 }],
        collectedAt: twoDaysAgo.toISOString(),
      });
    await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.7811,
        longitude: -122.4112,
        accuracyMeters: 14,
        recordedAt: oneHourAgo.toISOString(),
      });

    const delUsageRes = await request(app)
      .delete(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(delUsageRes.status).toBe(200);
    expect(delUsageRes.body.data.deletedCount).toBe(1);

    // Re-add one usage summary then wipe all device data atomically
    await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: twoDaysAgo.toISOString().slice(0, 10),
        timezone: 'UTC',
        totalForegroundMinutes: 30,
        apps: [],
        collectedAt: twoDaysAgo.toISOString(),
      });

    const delAllRes = await request(app)
      .delete(`/api/v1/devices/${deviceId}/data`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(delAllRes.status).toBe(200);
    expect(delAllRes.body.data).toMatchObject({
      deviceId,
      usageDeletedCount: 1,
      locationDeletedCount: 1,
    });

    const eventsRes = await request(app)
      .get(`/api/v1/devices/${deviceId}/consent-events`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const eventTypes = (eventsRes.body.data.events as Array<{ eventType: string }>).map(
      (e) => e.eventType,
    );
    expect(eventTypes).toContain('retention_updated');
    expect(eventTypes).toContain('data_exported');
    expect(eventTypes).toContain('data_deleted');

    // Audit Pino logs for zero leakage of secrets, coordinates, emails, or app package names
    const combinedLogs = capturedLogs.join('\n');
    expect(combinedLogs).not.toContain(owner.accessToken);
    expect(combinedLogs).not.toContain(owner.refreshToken);
    expect(combinedLogs).not.toContain(TEST_PASSWORD);
    expect(combinedLogs).not.toContain(owner.email);
    expect(combinedLogs).not.toContain('37.7749');
    expect(combinedLogs).not.toContain('-122.4194');
    expect(combinedLogs).not.toContain('com.secret.bank');
  });

  it('exports full account bundles, requires password for account deletion, cascades erasure, and rate-limits sensitive routes', async () => {
    const owner = await registerActor(app, 'delete-owner@example.com', ['sharer']);
    const viewer = await registerActor(app, 'delete-viewer@example.com', ['viewer']);

    const devRes = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Erasable Phone', appVersion: '0.1.0' });
    const deviceId = devRes.body.data.device.id as string;

    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ enabledScopes: ['usage', 'location'] });

    await pairViewerWithScopes(app, deviceId, owner.accessToken, viewer.accessToken, [
      'usage',
      'location',
    ]);

    const recentIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: recentIso.slice(0, 10),
        timezone: 'UTC',
        totalForegroundMinutes: 25,
        apps: [],
        collectedAt: recentIso,
      });
    await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.77,
        longitude: -122.41,
        accuracyMeters: 10,
        recordedAt: recentIso,
      });

    // Account export for owner and viewer
    const ownerExport = await request(app)
      .get('/api/v1/account/export')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerExport.status).toBe(200);
    expect(ownerExport.body.data.user.email).toBe('delete-owner@example.com');
    expect(ownerExport.body.data.devices).toHaveLength(1);
    expect(ownerExport.body.data.devices[0].usageDaily).toHaveLength(1);
    expect(ownerExport.body.data.devices[0].locationHistory).toHaveLength(1);

    const viewerExport = await request(app)
      .get('/api/v1/account/export')
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerExport.status).toBe(200);
    expect(viewerExport.body.data.devices).toHaveLength(0);
    expect(viewerExport.body.data.viewerShares).toHaveLength(1);
    expect(JSON.stringify(viewerExport.body.data)).not.toContain('delete-owner@example.com');

    // Wrong password must reject account deletion with 401
    const wrongPasswordRes = await request(app)
      .delete('/api/v1/account')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ password: 'WrongPassword123!' });
    expect(wrongPasswordRes.status).toBe(401);

    // Correct password deletes user, devices, telemetry, shares, tokens, and invalidates existing JWT
    const deleteRes = await request(app)
      .delete('/api/v1/account')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ password: TEST_PASSWORD });
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data).toEqual({
      deleted: true,
      deletedDevicesCount: 1,
      deletedUsageRecordsCount: 1,
      deletedLocationPointsCount: 1,
      revokedSharesCount: 1,
    });

    // Immediate revocation of previously valid JWT and refresh token
    expect(
      (
        await request(app)
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${owner.accessToken}`)
      ).status,
    ).toBe(401);
    expect(
      (await request(app).post('/api/v1/auth/refresh').send({ refreshToken: owner.refreshToken }))
        .status,
    ).toBe(401);

    // Viewer no longer sees deleted owner's device or share
    const viewerDevices = await request(app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerDevices.status).toBe(200);
    expect(viewerDevices.body.data.devices).toHaveLength(0);

    expect(await UserModel.countDocuments({ _id: owner.userId })).toBe(0);
    expect(await DeviceModel.countDocuments({ ownerUserId: owner.userId })).toBe(0);
    expect(await UsageDailyModel.countDocuments({ deviceId })).toBe(0);
    expect(await LocationPointModel.countDocuments({ deviceId })).toBe(0);
    expect(await DeviceShareModel.countDocuments({ deviceId })).toBe(0);
    expect(await ConsentEventModel.countDocuments({ deviceId })).toBe(0);

    // Sensitive rate limiter enforcement check on /account/export
    const limitedApp = createApp({
      config: createTestConfig({ authRateLimitMaxRequests: 3, rateLimitMaxRequests: 50 }),
      logger: createLogger({ level: 'silent' }),
    });
    const rlUser = await registerActor(limitedApp, 'rl-user@example.com', ['sharer']);
    const firstExport = await request(limitedApp)
      .get('/api/v1/account/export')
      .set('Authorization', `Bearer ${rlUser.accessToken}`);
    expect(firstExport.status).toBe(200);
    const secondExport = await request(limitedApp)
      .get('/api/v1/account/export')
      .set('Authorization', `Bearer ${rlUser.accessToken}`);
    expect(secondExport.status).toBe(200);
    const thirdExport = await request(limitedApp)
      .get('/api/v1/account/export')
      .set('Authorization', `Bearer ${rlUser.accessToken}`);
    expect(thirdExport.status).toBe(429);
    expect(thirdExport.body.error.code).toBe('RATE_LIMITED');
  });
});
