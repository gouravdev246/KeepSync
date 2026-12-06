import { createHmac, randomInt } from 'node:crypto';
import type {
  AcceptPairingRequest,
  DeviceShareSummary,
  PairingAcceptResponse,
  PairingCodeResponse,
  UpdateDeviceShareRequest,
} from '@togethertrack/shared-types';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PairingCodeExpiredError,
  PairingCodeInvalidError,
  PairingCodeUsedError,
  ValidationError,
} from '../lib/errors.js';
import type { AuthenticatedUser } from '../lib/requestContext.js';
import type { ConsentEventRepository } from '../repositories/consentEvent.repository.js';
import type { DeviceRepository } from '../repositories/device.repository.js';
import {
  toDeviceShareSummary,
  type DeviceShareRepository,
} from '../repositories/deviceShare.repository.js';
import type { PairingCodeRepository } from '../repositories/pairingCode.repository.js';
import type { DeviceAuthorizationService } from './deviceAuth.service.js';

const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAIRING_CODE_LENGTH = 10;

export interface PairingServiceDependencies {
  deviceRepository: DeviceRepository;
  pairingCodeRepository: PairingCodeRepository;
  deviceShareRepository: DeviceShareRepository;
  consentEventRepository: ConsentEventRepository;
  deviceAuthService: DeviceAuthorizationService;
  pairingCodeSecret: string;
  pairingCodeTtlSeconds: number;
  maxViewersPerDevice: number;
}

export class PairingService {
  private readonly deviceRepository: DeviceRepository;
  private readonly pairingCodeRepository: PairingCodeRepository;
  private readonly deviceShareRepository: DeviceShareRepository;
  private readonly consentEventRepository: ConsentEventRepository;
  private readonly deviceAuthService: DeviceAuthorizationService;
  private readonly pairingCodeSecret: string;
  private readonly pairingCodeTtlSeconds: number;
  private readonly maxViewersPerDevice: number;

  constructor(deps: PairingServiceDependencies) {
    this.deviceRepository = deps.deviceRepository;
    this.pairingCodeRepository = deps.pairingCodeRepository;
    this.deviceShareRepository = deps.deviceShareRepository;
    this.consentEventRepository = deps.consentEventRepository;
    this.deviceAuthService = deps.deviceAuthService;
    this.pairingCodeSecret = deps.pairingCodeSecret;
    this.pairingCodeTtlSeconds = deps.pairingCodeTtlSeconds;
    this.maxViewersPerDevice = deps.maxViewersPerDevice;
  }

  async createPairingCode(deviceId: string, ownerUserId: string): Promise<PairingCodeResponse> {
    await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);

    const occupiedSlots = await this.deviceShareRepository.countOccupiedSlots(deviceId);
    if (occupiedSlots >= this.maxViewersPerDevice) {
      throw new ConflictError('Maximum number of viewers for this device has been reached.');
    }

    const formattedCode = this.generateFormattedCode();
    const codeHash = this.hashPairingCode(formattedCode);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.pairingCodeTtlSeconds * 1000);

    await this.pairingCodeRepository.createCode({
      deviceId,
      createdByUserId: ownerUserId,
      codeHash,
      expiresAt,
    });

    return {
      deviceId,
      pairingCode: formattedCode,
      qrPayload: `togethertrack://pair?code=${encodeURIComponent(formattedCode)}`,
      expiresAt: expiresAt.toISOString(),
      expiresInSeconds: this.pairingCodeTtlSeconds,
    };
  }

  async acceptPairingCode(
    actor: AuthenticatedUser,
    input: AcceptPairingRequest,
  ): Promise<PairingAcceptResponse> {
    if (!actor.roles.includes('viewer')) {
      throw new ForbiddenError('A viewer role is required to accept a pairing code.');
    }

    const now = new Date();
    const codeHash = this.hashPairingCode(input.code);
    const existingCode = await this.pairingCodeRepository.findByCodeHash(codeHash);

    if (!existingCode) {
      throw new PairingCodeInvalidError();
    }
    if (existingCode.usedAt !== null) {
      throw new PairingCodeUsedError();
    }
    if (existingCode.expiresAt <= now) {
      throw new PairingCodeExpiredError();
    }

    const device = await this.deviceRepository.findById(existingCode.deviceId);
    if (!device || device.unlinkedAt !== null) {
      throw new NotFoundError('Device is no longer available for pairing.');
    }

    if (device.ownerUserId === actor.userId) {
      throw new ValidationError('Device owner cannot pair as a viewer on their own device.');
    }

    const existingShare = await this.deviceShareRepository.findByDeviceAndViewer(
      device.id,
      actor.userId,
    );
    if (
      existingShare &&
      (existingShare.status === 'pending' || existingShare.status === 'active')
    ) {
      throw new ConflictError('You already have a pending or active share for this device.');
    }

    const occupiedSlots = await this.deviceShareRepository.countOccupiedSlots(device.id);
    if (occupiedSlots >= this.maxViewersPerDevice) {
      throw new ConflictError('Maximum number of viewers for this device has been reached.');
    }

    const consumed = await this.pairingCodeRepository.consumeAtomically(
      codeHash,
      actor.userId,
      now,
    );
    if (!consumed) {
      throw new PairingCodeUsedError();
    }

    const share = await this.deviceShareRepository.createOrResetPendingShare(
      device.id,
      actor.userId,
      now,
    );

    await this.consentEventRepository.recordEvent({
      deviceId: device.id,
      shareId: share.id,
      actorUserId: actor.userId,
      targetViewerUserId: actor.userId,
      eventType: 'share_requested',
      scopes: [],
    });

    return {
      share: toDeviceShareSummary(share),
      device: {
        id: device.id,
        deviceLabel: device.deviceLabel,
        platform: device.platform,
      },
      awaitingOwnerConfirmation: true,
    };
  }

  async listDeviceShares(deviceId: string, ownerUserId: string): Promise<DeviceShareSummary[]> {
    await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);
    return this.deviceShareRepository.listForDeviceWithViewerEmails(deviceId);
  }

  async updateDeviceShare(
    deviceId: string,
    shareId: string,
    ownerUserId: string,
    input: UpdateDeviceShareRequest,
  ): Promise<DeviceShareSummary> {
    await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);

    const share = await this.deviceShareRepository.findByIdAndDevice(shareId, deviceId);
    if (!share) {
      throw new NotFoundError('Device share not found.');
    }

    if (share.status === 'revoked') {
      throw new ConflictError('Revoked shares cannot be reactivated; create a new pairing code.');
    }

    const now = new Date();

    if (input.status === 'revoked') {
      const revoked = await this.deviceShareRepository.updateNonRevokedShare(shareId, deviceId, {
        status: 'revoked',
        revokedAt: now,
      });
      if (!revoked) {
        throw new ConflictError('Share state changed concurrently.');
      }

      await this.consentEventRepository.recordEvent({
        deviceId,
        shareId: revoked.id,
        actorUserId: ownerUserId,
        targetViewerUserId: revoked.viewerUserId,
        eventType: 'share_revoked',
        scopes: revoked.scopes,
      });

      return toDeviceShareSummary(revoked);
    }

    if (share.status === 'pending') {
      if (input.status !== 'active') {
        throw new ValidationError(
          'Pending shares must be confirmed with status "active" by the device owner.',
        );
      }

      const confirmedScopes = input.scopes ?? [];
      const activated = await this.deviceShareRepository.updateNonRevokedShare(shareId, deviceId, {
        status: 'active',
        scopes: confirmedScopes,
        consentedAt: now,
      });
      if (!activated) {
        throw new ConflictError('Share state changed concurrently.');
      }

      await this.consentEventRepository.recordEvent({
        deviceId,
        shareId: activated.id,
        actorUserId: ownerUserId,
        targetViewerUserId: activated.viewerUserId,
        eventType: 'share_confirmed',
        scopes: activated.scopes,
      });

      return toDeviceShareSummary(activated);
    }

    // Active share scope update
    const nextScopes = input.scopes ?? share.scopes;
    const updated = await this.deviceShareRepository.updateNonRevokedShare(shareId, deviceId, {
      scopes: nextScopes,
    });
    if (!updated) {
      throw new ConflictError('Share state changed concurrently.');
    }

    await this.consentEventRepository.recordEvent({
      deviceId,
      shareId: updated.id,
      actorUserId: ownerUserId,
      targetViewerUserId: updated.viewerUserId,
      eventType: 'scopes_updated',
      scopes: updated.scopes,
    });

    return toDeviceShareSummary(updated);
  }

  async revokeOrUnlinkShare(
    deviceId: string,
    shareId: string,
    actorUserId: string,
  ): Promise<DeviceShareSummary> {
    const device = await this.deviceRepository.findById(deviceId);
    if (!device) {
      throw new NotFoundError('Device not found.');
    }

    const share = await this.deviceShareRepository.findByIdAndDevice(shareId, deviceId);
    const isOwner = device.ownerUserId === actorUserId;
    const isShareViewer = share !== null && share.viewerUserId === actorUserId;

    if (!isOwner && !isShareViewer) {
      throw new ForbiddenError('You do not have permission to revoke this share.');
    }

    if (device.unlinkedAt !== null) {
      throw new NotFoundError('Device has been unlinked.');
    }

    if (!share) {
      throw new NotFoundError('Device share not found.');
    }

    if (share.status === 'revoked') {
      return toDeviceShareSummary(share);
    }

    const now = new Date();
    const revoked = await this.deviceShareRepository.updateNonRevokedShare(shareId, deviceId, {
      status: 'revoked',
      revokedAt: now,
    });
    if (!revoked) {
      const latest = await this.deviceShareRepository.findByIdAndDevice(shareId, deviceId);
      if (latest) {
        return toDeviceShareSummary(latest);
      }
      throw new NotFoundError('Device share not found.');
    }

    await this.consentEventRepository.recordEvent({
      deviceId,
      shareId: revoked.id,
      actorUserId,
      targetViewerUserId: revoked.viewerUserId,
      eventType: 'share_revoked',
      scopes: revoked.scopes,
    });

    return toDeviceShareSummary(revoked);
  }

  hashPairingCode(rawCode: string): string {
    const normalized = rawCode.replace(/[\s-]+/g, '').toUpperCase();
    return createHmac('sha256', this.pairingCodeSecret).update(normalized).digest('hex');
  }

  private generateFormattedCode(): string {
    let chars = '';
    for (let i = 0; i < PAIRING_CODE_LENGTH; i += 1) {
      chars += PAIRING_ALPHABET[randomInt(0, PAIRING_ALPHABET.length)];
    }
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  }
}
