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
    jwtAccessSecret: 'usage-test-access-secret-minimum-32-chars-1234',
    jwtRefreshSecret: 'usage-test-refresh-secret-minimum-32-chars-5678',
    pairingCodeSecret: 'usage-test-code-secret-minimum-32-chars-9012',
    jwtAccessTtlSeconds: 900,
    jwtRefreshTtlSeconds: 3600,
    pairingCodeTtlSeconds: 600,
    defaultUsageRetentionDays: 30,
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

function isoDateDaysAgo(daysAgo: number): string {
  const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

function isoTimestampMinutesAgo(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60 * 1000).toISOString();
}

describe('Milestone 5 Usage Sync API Integration', () => {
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

  it('supports idempotent usage upserts, monotonic snapshot protection, date boundaries, and query filters', async () => {
    const owner = await registerUser(app, 'usage-owner@example.com', ['sharer']);
    const deviceRes = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        platform: 'android',
        deviceLabel: 'Pixel 9 Pro',
        appVersion: '0.1.0',
      });
    expect(deviceRes.status).toBe(201);
    const deviceId = deviceRes.body.data.device.id as string;

    // Enable usage sharing scope on the device
    const enableScope = await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ enabledScopes: ['usage'] });
    expect(enableScope.status).toBe(200);

    const day1 = isoDateDaysAgo(2);
    const day2 = isoDateDaysAgo(1);
    const olderCollectedAt = isoTimestampMinutesAgo(30);
    const newerCollectedAt = isoTimestampMinutesAgo(10);

    // 1. Initial upload for day1
    const firstUpload = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: day1,
        timezone: 'America/Los_Angeles',
        totalForegroundMinutes: 45,
        apps: [{ packageName: 'com.example.reader', displayName: 'Reader', foregroundMinutes: 45 }],
        collectedAt: olderCollectedAt,
      });
    expect(firstUpload.status).toBe(200);
    expect(firstUpload.body.data.updated).toBe(true);
    expect(firstUpload.body.data.summary.totalForegroundMinutes).toBe(45);

    // 2. Newer snapshot updates the same (deviceId, localDate) without creating a duplicate doc
    const updatedUpload = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: day1,
        timezone: 'America/Los_Angeles',
        totalForegroundMinutes: 80,
        apps: [
          { packageName: 'com.example.reader', displayName: 'Reader', foregroundMinutes: 50 },
          { packageName: 'com.example.notes', displayName: 'Notes', foregroundMinutes: 30 },
        ],
        collectedAt: newerCollectedAt,
      });
    expect(updatedUpload.status).toBe(200);
    expect(updatedUpload.body.data.updated).toBe(true);
    expect(updatedUpload.body.data.summary.totalForegroundMinutes).toBe(80);
    expect(await UsageDailyModel.countDocuments({ deviceId, localDate: day1 })).toBe(1);

    // 3. Delayed stale retry with older collectedAt must not regress newer summary
    const staleRetry = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: day1,
        timezone: 'America/Los_Angeles',
        totalForegroundMinutes: 45,
        apps: [{ packageName: 'com.example.reader', displayName: 'Reader', foregroundMinutes: 45 }],
        collectedAt: olderCollectedAt,
      });
    expect(staleRetry.status).toBe(200);
    expect(staleRetry.body.data.updated).toBe(false);
    expect(staleRetry.body.data.summary.totalForegroundMinutes).toBe(80);

    // 4. Date boundary rollover creates second distinct daily document and updates device.lastSeenAt
    const day2Upload = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        localDate: day2,
        timezone: 'America/Los_Angeles',
        totalForegroundMinutes: 30,
        apps: [{ packageName: 'com.example.maps', displayName: 'Maps', foregroundMinutes: 30 }],
        collectedAt: isoTimestampMinutesAgo(5),
      });
    expect(day2Upload.status).toBe(200);
    expect(await UsageDailyModel.countDocuments({ deviceId })).toBe(2);

    const deviceCheck = await request(app)
      .get(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(deviceCheck.status).toBe(200);
    expect(deviceCheck.body.data.device.lastSeenAt).toBeTruthy();

    // 5. Read returns chronologically sorted summaries and respects date / days query filters
    const listAll = await request(app)
      .get(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(listAll.status).toBe(200);
    expect(listAll.body.data.retentionDays).toBe(30);
    expect(listAll.body.data.summaries.map((s: { localDate: string }) => s.localDate)).toEqual([
      day1,
      day2,
    ]);

    const listLatestOne = await request(app)
      .get(`/api/v1/devices/${deviceId}/usage-daily?days=1`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(listLatestOne.status).toBe(200);
    expect(listLatestOne.body.data.summaries).toHaveLength(1);
    expect(listLatestOne.body.data.summaries[0].localDate).toBe(day2);

    const logsCombined = capturedLogs.join('\n');
    expect(logsCombined).not.toContain('com.example.reader');
  });

  it('enforces owner consent, sharingPaused, viewer scopes, revocation, and rejects invalid timestamps', async () => {
    const owner = await registerUser(app, 'consent-owner@example.com', ['sharer']);
    const viewer = await registerUser(app, 'consent-viewer@example.com', ['viewer']);

    const deviceRes = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        platform: 'android',
        deviceLabel: 'Work Pixel',
        appVersion: '0.1.0',
      });
    const deviceId = deviceRes.body.data.device.id as string;

    const validPayload = {
      localDate: isoDateDaysAgo(0),
      timezone: 'UTC',
      totalForegroundMinutes: 25,
      apps: [{ packageName: 'com.example.mail', displayName: 'Mail', foregroundMinutes: 25 }],
      collectedAt: isoTimestampMinutesAgo(2),
    };

    // Upload blocked before usage scope is enabled
    const blockedNoScope = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(validPayload);
    expect(blockedNoScope.status).toBe(403);
    expect(blockedNoScope.body.error.code).toBe('PERMISSION_SCOPE_REQUIRED');

    // Enable usage scope & upload
    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ enabledScopes: ['usage'] });

    const okUpload = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(validPayload);
    expect(okUpload.status).toBe(200);

    // Pause sharing -> owner upload is rejected immediately
    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ sharingPaused: true });

    const blockedPaused = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(validPayload);
    expect(blockedPaused.status).toBe(403);
    expect(blockedPaused.body.error.code).toBe('FORBIDDEN');

    await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ sharingPaused: false });

    // Future timestamp & expired timestamp validation rejections
    const futureUpload = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        ...validPayload,
        collectedAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });
    expect(futureUpload.status).toBe(400);

    const expiredUpload = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        ...validPayload,
        collectedAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString(),
      });
    expect(expiredUpload.status).toBe(400);

    // Pair viewer with location-only first -> viewer cannot upload or read usage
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
      .send({ status: 'active', scopes: ['location'] });

    const viewerUploadBlocked = await request(app)
      .post(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send(validPayload);
    expect(viewerUploadBlocked.status).toBe(403);

    const viewerScopeBlocked = await request(app)
      .get(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerScopeBlocked.status).toBe(403);
    expect(viewerScopeBlocked.body.error.code).toBe('PERMISSION_SCOPE_REQUIRED');

    // Grant usage scope -> viewer reads summary cleanly
    await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ scopes: ['usage'] });

    const viewerAllowed = await request(app)
      .get(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerAllowed.status).toBe(200);
    expect(viewerAllowed.body.data.summaries).toHaveLength(1);

    // Revoke share -> immediate block
    await request(app)
      .delete(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    const viewerRevoked = await request(app)
      .get(`/api/v1/devices/${deviceId}/usage-daily`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerRevoked.status).toBe(403);
    expect(viewerRevoked.body.error.code).toBe('FORBIDDEN');
  });
});
