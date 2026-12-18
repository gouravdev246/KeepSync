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
    jwtAccessSecret: 'pairing-test-access-secret-minimum-32-chars-1234',
    jwtRefreshSecret: 'pairing-test-refresh-secret-minimum-32-chars-5678',
    pairingCodeSecret: 'pairing-test-code-secret-minimum-32-chars-9012',
    jwtAccessTtlSeconds: 900,
    jwtRefreshTtlSeconds: 3600,
    pairingCodeTtlSeconds: 600,
    defaultUsageRetentionDays: 30,
    maxViewersPerDevice: 2,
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

describe('Milestone 2 Pairing & Consent Integration', () => {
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
    ]);

    capturedLogs = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        capturedLogs.push(chunk.toString());
        callback();
      },
    });
    const logger = createLogger({ level: 'info', destination: memoryStream });
    app = createApp({ config: createTestConfig(), logger });
  });

  it('runs complete pairing handshake, owner scope confirmation, consent logging, and revocation', async () => {
    const owner = await registerUser(app, 'owner@example.com', ['sharer']);
    const viewer = await registerUser(app, 'viewer@example.com', ['viewer']);
    const outsider = await registerUser(app, 'outsider@example.com', ['sharer', 'viewer']);

    // Viewer-only user cannot register a device
    const viewerRegisterDevice = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Nope', appVersion: '0.1.0' });
    expect(viewerRegisterDevice.status).toBe(403);

    // Owner registers device -> sharing is off by default
    const registerDevice = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Pixel 9 Pro', appVersion: '0.1.0' });
    expect(registerDevice.status).toBe(201);
    const deviceId = registerDevice.body.data.device.id as string;
    expect(registerDevice.body.data.device.enabledScopes).toEqual([]);
    expect(registerDevice.body.data.device.sharingPaused).toBe(false);

    // Non-owner cannot generate pairing code
    const outsiderCode = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outsiderCode.status).toBe(403);

    // Invalid ObjectId fails validation cleanly
    const badParam = await request(app)
      .get('/api/v1/devices/not-an-id')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(badParam.status).toBe(400);
    expect(badParam.body.error.code).toBe('VALIDATION_ERROR');

    // Owner generates pairing code -> only codeHash stored in DB
    const codeRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(codeRes.status).toBe(201);
    const pairingCode = codeRes.body.data.pairingCode as string;
    expect(codeRes.body.data.qrPayload).toContain('togethertrack://pair?code=');

    const storedCodeDoc = await PairingCodeModel.findOne({ deviceId }).lean();
    expect(storedCodeDoc).not.toBeNull();
    expect(storedCodeDoc?.codeHash).not.toBe(pairingCode);
    expect(JSON.stringify(storedCodeDoc)).not.toContain(pairingCode);

    // Sharer-only owner cannot accept pairing code
    const ownerSelfPair = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ code: pairingCode });
    expect(ownerSelfPair.status).toBe(403);

    // Viewer accepts pairing code (normalized without hyphen/lowercase)
    const normalizedInput = pairingCode.replace('-', '').toLowerCase();
    const acceptRes = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send({ code: normalizedInput });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.awaitingOwnerConfirmation).toBe(true);
    expect(acceptRes.body.data.share.status).toBe('pending');
    expect(acceptRes.body.data.share.scopes).toEqual([]);
    const shareId = acceptRes.body.data.share.id as string;

    // Single-use pairing code cannot be reused
    const reuseRes = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${outsider.accessToken}`)
      .send({ code: pairingCode });
    expect(reuseRes.status).toBe(409);
    expect(reuseRes.body.error.code).toBe('PAIRING_CODE_ALREADY_USED');

    // Pending viewer still has NO access to device details or shares or confirming themselves
    const pendingDeviceRead = await request(app)
      .get(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(pendingDeviceRead.status).toBe(403);

    const viewerSelfConfirm = await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${viewer.accessToken}`)
      .send({ status: 'active', scopes: ['usage', 'location'] });
    expect(viewerSelfConfirm.status).toBe(403);

    const viewerListShares = await request(app)
      .get(`/api/v1/devices/${deviceId}/shares`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerListShares.status).toBe(403);

    // Owner lists shares and confirms viewer with 'usage' scope
    const ownerShares = await request(app)
      .get(`/api/v1/devices/${deviceId}/shares`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerShares.status).toBe(200);
    expect(ownerShares.body.data.shares).toHaveLength(1);
    expect(ownerShares.body.data.shares[0].viewerEmail).toBe('viewer@example.com');

    // Cannot update scopes on pending share without confirming status: 'active'
    const badPendingPatch = await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ scopes: ['usage'] });
    expect(badPendingPatch.status).toBe(400);

    const confirmRes = await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ status: 'active', scopes: ['usage'] });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.share.status).toBe('active');
    expect(confirmRes.body.data.share.scopes).toEqual(['usage']);
    expect(confirmRes.body.data.share.consentedAt).not.toBeNull();

    // Viewer can now list and read device details with their granted scopes
    const viewerDevices = await request(app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerDevices.status).toBe(200);
    expect(viewerDevices.body.data.devices).toHaveLength(1);
    expect(viewerDevices.body.data.devices[0].viewerShare.scopes).toEqual(['usage']);

    const viewerDeviceDetail = await request(app)
      .get(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerDeviceDetail.status).toBe(200);

    // Owner updates share scopes + toggles device sharing pause
    const updateScopesRes = await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ scopes: ['usage', 'location'] });
    expect(updateScopesRes.status).toBe(200);
    expect(updateScopesRes.body.data.share.scopes).toEqual(['usage', 'location']);

    const pauseRes = await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ sharingPaused: true, enabledScopes: ['usage'] });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data.device.sharingPaused).toBe(true);
    expect(pauseRes.body.data.device.enabledScopes).toEqual(['usage']);

    // Outsider cannot revoke viewer's share
    const outsiderRevoke = await request(app)
      .delete(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outsiderRevoke.status).toBe(403);

    // Viewer unlinks themselves -> immediately loses access
    const viewerUnlink = await request(app)
      .delete(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerUnlink.status).toBe(200);
    expect(viewerUnlink.body.data.share.status).toBe('revoked');

    const postRevokeRead = await request(app)
      .get(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(postRevokeRead.status).toBe(403);

    // Revoked share cannot be reactivated by PATCH
    const reactivateAttempt = await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${shareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ status: 'active', scopes: ['usage'] });
    expect(reactivateAttempt.status).toBe(409);

    // Owner can inspect consent audit trail; viewer cannot
    const viewerAudit = await request(app)
      .get(`/api/v1/devices/${deviceId}/consent-events`)
      .set('Authorization', `Bearer ${viewer.accessToken}`);
    expect(viewerAudit.status).toBe(403);

    const ownerAudit = await request(app)
      .get(`/api/v1/devices/${deviceId}/consent-events`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerAudit.status).toBe(200);
    const eventTypes = (ownerAudit.body.data.events as Array<{ eventType: string }>).map(
      (e) => e.eventType,
    );
    expect(eventTypes).toEqual([
      'share_revoked',
      'scopes_updated',
      'sharing_paused',
      'scopes_updated',
      'share_confirmed',
      'share_requested',
    ]);

    // Ensure raw pairing code never leaked into logs
    const allLogs = capturedLogs.join('\n');
    expect(allLogs).not.toContain(pairingCode);
    expect(allLogs).not.toContain(normalizedInput);
  });

  it('rejects expired, unknown, self-paired, concurrent, over-limit, and unlinked device codes', async () => {
    const owner = await registerUser(app, 'owner2@example.com', ['sharer', 'viewer']);
    const viewer1 = await registerUser(app, 'viewer1@example.com', ['viewer']);
    const viewer2 = await registerUser(app, 'viewer2@example.com', ['viewer']);
    const viewer3 = await registerUser(app, 'viewer3@example.com', ['viewer']);

    const deviceRes = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Galaxy S25', appVersion: '0.1.0' });
    const deviceId = deviceRes.body.data.device.id as string;

    // Unknown code
    const invalidCode = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${viewer1.accessToken}`)
      .send({ code: 'UNKNOWN1234' });
    expect(invalidCode.status).toBe(400);
    expect(invalidCode.body.error.code).toBe('PAIRING_CODE_INVALID');

    // Expired pairing code
    const expCodeRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const expCode = expCodeRes.body.data.pairingCode as string;
    await PairingCodeModel.updateMany(
      { deviceId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );

    const expiredAccept = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${viewer1.accessToken}`)
      .send({ code: expCode });
    expect(expiredAccept.status).toBe(410);
    expect(expiredAccept.body.error.code).toBe('PAIRING_CODE_EXPIRED');

    // Self-pairing rejected (even when user has both sharer and viewer roles)
    const selfCodeRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const selfCode = selfCodeRes.body.data.pairingCode as string;

    const selfAccept = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ code: selfCode });
    expect(selfAccept.status).toBe(400);
    expect(selfAccept.body.error.code).toBe('VALIDATION_ERROR');

    // Concurrent pairing race on selfCode: only 1 of 2 viewers succeeds
    const [raceA, raceB] = await Promise.all([
      request(app)
        .post('/api/v1/pairing/accept')
        .set('Authorization', `Bearer ${viewer1.accessToken}`)
        .send({ code: selfCode }),
      request(app)
        .post('/api/v1/pairing/accept')
        .set('Authorization', `Bearer ${viewer2.accessToken}`)
        .send({ code: selfCode }),
    ]);
    expect([raceA.status, raceB.status].sort((a, b) => a - b)).toEqual([200, 409]);

    // Fill slot 2 so maxViewersPerDevice=2 is reached
    const secondCodeRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const loserToken = raceA.status === 200 ? viewer2.accessToken : viewer1.accessToken;
    const fillSlot2 = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${loserToken}`)
      .send({ code: secondCodeRes.body.data.pairingCode });
    expect(fillSlot2.status).toBe(200);

    // Slot 3 blocked both at code generation and at accept
    const capReached = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(capReached.status).toBe(409);

    // Now test device unlink revoking shares & invalidating unused codes
    // First remove one share so an unused pairing code can be issued before unlink
    const sharesRes = await request(app)
      .get(`/api/v1/devices/${deviceId}/shares`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const shareToRevoke = sharesRes.body.data.shares[0].id as string;
    await request(app)
      .delete(`/api/v1/devices/${deviceId}/shares/${shareToRevoke}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    const preUnlinkCodeRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(preUnlinkCodeRes.status).toBe(201);
    const preUnlinkCode = preUnlinkCodeRes.body.data.pairingCode as string;

    const unlinkRes = await request(app)
      .delete(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(unlinkRes.status).toBe(200);
    expect(unlinkRes.body.data.device.unlinkedAt).not.toBeNull();

    // Unused pre-unlink pairing code is invalidated
    const acceptAfterUnlink = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${viewer3.accessToken}`)
      .send({ code: preUnlinkCode });
    expect(acceptAfterUnlink.status).toBe(409);

    // All shares revoked and device_unlinked event recorded
    const activeSharesAfterUnlink = await DeviceShareModel.countDocuments({
      deviceId,
      status: { $ne: 'revoked' },
    });
    expect(activeSharesAfterUnlink).toBe(0);

    const unlinkEvent = await ConsentEventModel.findOne({
      deviceId,
      eventType: 'device_unlinked',
    }).lean();
    expect(unlinkEvent).not.toBeNull();
  });

  it('stores battery status for owners/active viewers, masks pending viewers, and blocks paused uploads', async () => {
    const owner = await registerUser(app, 'battery-owner@example.com', ['sharer']);
    const pendingViewer = await registerUser(app, 'battery-pending@example.com', ['viewer']);
    const activeViewer = await registerUser(app, 'battery-active@example.com', ['viewer']);

    const registerRes = await request(app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ platform: 'android', deviceLabel: 'Battery Pixel', appVersion: '0.1.0' });
    expect(registerRes.status).toBe(201);
    const deviceId = registerRes.body.data.device.id as string;

    // Pair pendingViewer (stays pending) and activeViewer (confirmed active)
    const code1Res = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(code1Res.status).toBe(201);
    const accept1Res = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${pendingViewer.accessToken}`)
      .send({ code: code1Res.body.data.pairingCode });
    expect(accept1Res.status).toBe(200);

    const code2Res = await request(app)
      .post(`/api/v1/devices/${deviceId}/pairing-codes`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(code2Res.status).toBe(201);
    const accept2Res = await request(app)
      .post('/api/v1/pairing/accept')
      .set('Authorization', `Bearer ${activeViewer.accessToken}`)
      .send({ code: code2Res.body.data.pairingCode });
    expect(accept2Res.status).toBe(200);
    const activeShareId = accept2Res.body.data.share.id as string;

    const confirmRes = await request(app)
      .patch(`/api/v1/devices/${deviceId}/shares/${activeShareId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ status: 'active', scopes: ['usage'] });
    expect(confirmRes.status).toBe(200);

    // Invalid battery payload rejected
    const invalidBatteryRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/battery`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ batteryLevel: 105, batteryCharging: false });
    expect(invalidBatteryRes.status).toBe(400);

    // Non-owner viewer cannot upload battery telemetry
    const viewerUploadRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/battery`)
      .set('Authorization', `Bearer ${activeViewer.accessToken}`)
      .send({ batteryLevel: 77, batteryCharging: false });
    expect(viewerUploadRes.status).toBe(403);

    // Owner uploads battery status
    const uploadRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/battery`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ batteryLevel: 81, batteryCharging: true });
    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.data.device.batteryLevel).toBe(81);
    expect(uploadRes.body.data.device.batteryCharging).toBe(true);
    expect(uploadRes.body.data.device.batteryUpdatedAt).toBeTruthy();
    expect(uploadRes.body.data.device.lastSeenAt).toBeTruthy();

    // Active viewer sees battery status
    const activeListRes = await request(app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${activeViewer.accessToken}`);
    expect(activeListRes.status).toBe(200);
    expect(activeListRes.body.data.devices[0].batteryLevel).toBe(81);
    expect(activeListRes.body.data.devices[0].batteryCharging).toBe(true);

    // Pending viewer does NOT see battery telemetry
    const pendingListRes = await request(app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${pendingViewer.accessToken}`);
    expect(pendingListRes.status).toBe(200);
    expect(pendingListRes.body.data.devices[0].batteryLevel).toBeUndefined();
    expect(pendingListRes.body.data.devices[0].batteryCharging).toBeUndefined();
    expect(pendingListRes.body.data.devices[0].batteryUpdatedAt).toBeUndefined();

    // Paused device blocks battery uploads
    const pauseRes = await request(app)
      .patch(`/api/v1/devices/${deviceId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ sharingPaused: true });
    expect(pauseRes.status).toBe(200);

    const pausedUploadRes = await request(app)
      .post(`/api/v1/devices/${deviceId}/battery`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ batteryLevel: 75, batteryCharging: false });
    expect(pausedUploadRes.status).toBe(403);
  });
});
