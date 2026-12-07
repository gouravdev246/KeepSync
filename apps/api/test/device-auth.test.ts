import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectToDatabase, disconnectFromDatabase } from '../src/db/connection.js';
import { ForbiddenError, NotFoundError, PermissionScopeRequiredError } from '../src/lib/errors.js';
import { DeviceModel } from '../src/models/device.model.js';
import { DeviceShareModel } from '../src/models/deviceShare.model.js';
import { UserModel } from '../src/models/user.model.js';
import { DeviceRepository } from '../src/repositories/device.repository.js';
import { DeviceShareRepository } from '../src/repositories/deviceShare.repository.js';
import { UserRepository } from '../src/repositories/user.repository.js';
import { DeviceAuthorizationService } from '../src/services/deviceAuth.service.js';

describe('DeviceAuthorizationService', () => {
  let mongod: MongoMemoryServer | undefined;
  const userRepo = new UserRepository();
  const deviceRepo = new DeviceRepository();
  const shareRepo = new DeviceShareRepository();
  const authService = new DeviceAuthorizationService(deviceRepo, shareRepo);

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectToDatabase(mongod.getUri());
    await Promise.all([
      UserModel.createIndexes(),
      DeviceModel.createIndexes(),
      DeviceShareModel.createIndexes(),
    ]);
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await mongod?.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      DeviceModel.deleteMany({}),
      DeviceShareModel.deleteMany({}),
    ]);
  });

  it('enforces owner access, active share scopes, and pending/revoked/unlinked blocks', async () => {
    const owner = await userRepo.createUser({
      email: 'owner@example.com',
      passwordHash: 'hash-placeholder',
      roles: ['sharer'],
    });
    const viewer = await userRepo.createUser({
      email: 'viewer@example.com',
      passwordHash: 'hash-placeholder',
      roles: ['viewer'],
    });
    const stranger = await userRepo.createUser({
      email: 'stranger@example.com',
      passwordHash: 'hash-placeholder',
      roles: ['viewer'],
    });

    const device = await deviceRepo.createDevice({
      ownerUserId: owner.id,
      platform: 'android',
      deviceLabel: 'Pixel 8',
      appVersion: '0.1.0',
    });

    // Owner has full access
    const ownerAuth = await authService.authorizeDeviceAccess(device.id, owner.id, 'location');
    expect(ownerAuth.accessRole).toBe('owner');
    await expect(authService.assertOwnerAccess(device.id, viewer.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    // Stranger denied
    await expect(authService.authorizeDeviceAccess(device.id, stranger.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    // Pending viewer denied
    const now = new Date();
    const pendingShare = await shareRepo.createOrResetPendingShare(device.id, viewer.id, now);
    await expect(authService.authorizeDeviceAccess(device.id, viewer.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    // Confirm with ['usage'] only -> 'usage' allowed, 'location' denied with PERMISSION_SCOPE_REQUIRED
    await shareRepo.updateNonRevokedShare(pendingShare.id, device.id, {
      status: 'active',
      scopes: ['usage'],
      consentedAt: now,
    });

    const viewerUsage = await authService.authorizeDeviceAccess(device.id, viewer.id, 'usage');
    expect(viewerUsage.accessRole).toBe('viewer');
    expect(viewerUsage.effectiveScopes).toEqual(['usage']);

    await expect(
      authService.authorizeDeviceAccess(device.id, viewer.id, 'location'),
    ).rejects.toBeInstanceOf(PermissionScopeRequiredError);

    // Revoked share denied
    await shareRepo.updateNonRevokedShare(pendingShare.id, device.id, {
      status: 'revoked',
      revokedAt: new Date(),
    });
    await expect(
      authService.authorizeDeviceAccess(device.id, viewer.id, 'usage'),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // Re-activate share and unlink device -> owner gets NotFoundError, viewer gets ForbiddenError
    await DeviceShareModel.updateOne(
      { _id: pendingShare.id },
      { $set: { status: 'active', revokedAt: null } },
    );
    await deviceRepo.markUnlinked(device.id, owner.id, new Date());

    await expect(authService.authorizeDeviceAccess(device.id, owner.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      authService.authorizeDeviceAccess(device.id, viewer.id, 'usage'),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
