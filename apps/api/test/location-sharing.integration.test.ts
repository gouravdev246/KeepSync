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

function createTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    host: '127.0.0.1',
    logLevel: 'info',
    trustProxy: false,
    corsAllowedOrigins: ['http://localhost:3000'],
    mongodbUri: 'mongodb://127.0.0.1:27017/unused',
    jwtAccessSecret: 'location-test-access-secret-minimum-32-chars-12',
    jwtRefreshSecret: 'location-test-refresh-secret-minimum-32-chars-34',
    pairingCodeSecret: 'location-test-code-secret-minimum-32-chars-56',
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

async function registerUser(
  app: ReturnType<typeof createApp>,
  email: string,
  roles: readonly ('sharer' | 'viewer')[],
) {
  const res = await request(app).post('/api/v1/auth/register').send({
    email,
    password: 'StrongTestPassword2026!',
    roles,
  });
  expect(res.status).toBe(201);
  return {
    userId: res.body.data.user.id as string,
    accessToken: res.body.data.tokens.accessToken as string,
  };
}

describe('Milestone 6 Location Sharing API Integration', () => {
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

  it('enforces location consent, validates coordinates/timestamps, deduplicates retries, and supports retention & deletion', async () => {
    const owner = await registerUser(app, 'loc-owner@example.com', ['sharer']);
    const viewer = await registerUser(app, 'loc-viewer@example.com', ['viewer']);

    const deviceRes = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Location Pixel', appVersion: '0.1.0' });
    const deviceId = deviceRes.body.data.device.id as string;

    const pointTime1 = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const pointTime2 = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    // 1. Upload rejected when location scope is off by default
    const deniedNoScope = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.42211,
        longitude: -122.08422,
        accuracyMeters: 15,
        recordedAt: pointTime1,
      });
    expect(deniedNoScope.status).toBe(403);
    expect(deniedNoScope.body.error.code).toBe('PERMISSION_SCOPE_REQUIRED');

    // Enable location scope
    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ enabledScopes: ['location'] });

    // 2. Reject invalid coordinates & timestamps
    const badLat = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 99,
        longitude: -122.08,
        accuracyMeters: 15,
        recordedAt: pointTime1,
      });
    expect(badLat.status).toBe(400);

    const badFuture = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.42,
        longitude: -122.08,
        accuracyMeters: 15,
        recordedAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });
    expect(badFuture.status).toBe(400);

    const expiredOld = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.42,
        longitude: -122.08,
        accuracyMeters: 15,
        recordedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
      });
    expect(expiredOld.status).toBe(400);

    // 3. Valid upload + idempotent retry on same timestamp + second point
    const upload1 = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.42211,
        longitude: -122.08422,
        accuracyMeters: 15,
        recordedAt: pointTime1,
      });
    expect(upload1.status).toBe(201);
    expect(upload1.body.data.created).toBe(true);

    const retry1 = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.42211,
        longitude: -122.08422,
        accuracyMeters: 15,
        recordedAt: pointTime1,
      });
    expect(retry1.status).toBe(200);
    expect(retry1.body.data.created).toBe(false);

    const upload2 = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.429,
        longitude: -122.091,
        accuracyMeters: 20,
        recordedAt: pointTime2,
      });
    expect(upload2.status).toBe(201);
    expect(await LocationPointModel.countDocuments({ deviceId })).toBe(2);

    // Expired doc manually inserted past TTL boundary must not be served by queries
    await LocationPointModel.create({
      deviceId,
      latitude: 10,
      longitude: 10,
      accuracyMeters: 50,
      recordedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      uploadedAt: new Date(),
      expiresAt: new Date(Date.now() - 60_000),
    });

    // 4. Pause blocks uploads immediately
    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ sharingPaused: true });

    const pausedUpload = await request(app)
      .post(`/api/v1/devices/${deviceId}/location`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        latitude: 37.43,
        longitude: -122.09,
        accuracyMeters: 10,
        recordedAt: new Date().toISOString(),
      });
    expect(pausedUpload.status).toBe(403);

    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ sharingPaused: false });

    // 5. Pair viewer with usage-only scope first -> blocked on location history
    const codeRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const acceptRes = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send({ code: codeRes.body.data.pairingCode });
    const shareId = acceptRes.body.data.share.id as string;

    await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ status: 'active', scopes: ['usage'] });

    const viewerNoLocationScope = await request(app)
      .get(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerNoLocationScope.status).toBe(403);
    expect(viewerNoLocationScope.body.error.code).toBe('PERMISSION_SCOPE_REQUIRED');

    // Grant location scope -> viewer gets non-expired points ascending
    await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ scopes: ['location'] });

    const viewerAllowed = await request(app)
      .get(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerAllowed.status).toBe(200);
    expect(viewerAllowed.body.data.retentionDays).toBe(7);
    expect(viewerAllowed.body.data.points).toHaveLength(2);
    expect(viewerAllowed.body.data.points[1].latitude).toBeCloseTo(37.429, 4);

    // Viewer cannot upload or delete history
    const viewerDeleteDenied = await request(app)
      .delete(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerDeleteDenied.status).toBe(403);

    // Revoking viewer blocks read immediately
    await request(app)
      .delete(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    const viewerRevoked = await request(app)
      .get(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerRevoked.status).toBe(403);

    // Owner deletes stored location history
    const ownerDelete = await request(app)
      .delete(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerDelete.status).toBe(200);
    expect(ownerDelete.body.data.deletedCount).toBe(3);

    const afterDelete = await request(app)
      .get(`/api/v1/devices/${deviceId}/location-history`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.data.points).toEqual([]);

    const logsCombined = capturedLogs.join('\n');
    expect(logsCombined).not.toContain('37.42211');
    expect(logsCombined).not.toContain('-122.08422');
  });
});
