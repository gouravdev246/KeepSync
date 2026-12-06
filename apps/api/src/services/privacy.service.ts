import type {
  AccountExportBundle,
  DeleteAccountRequest,
  DeleteAccountResponse,
  DeleteDeviceDataResponse,
  DeleteUsageHistoryResponse,
  DeviceExportBundle,
  ViewerShareExportEntry,
} from '@togethertrack/shared-types';
import { RETENTION_DEFAULTS } from '@togethertrack/shared-types';
import { UnauthorizedError } from '../lib/errors.js';
import type { ConsentEventRepository } from '../repositories/consentEvent.repository.js';
import type { DeviceEntity, DeviceRepository } from '../repositories/device.repository.js';
import {
  toDeviceShareSummary,
  type DeviceShareRepository,
} from '../repositories/deviceShare.repository.js';
import type { LocationPointRepository } from '../repositories/locationPoint.repository.js';
import type { PairingCodeRepository } from '../repositories/pairingCode.repository.js';
import type { RefreshTokenRepository } from '../repositories/refreshToken.repository.js';
import type { UsageDailyRepository } from '../repositories/usageDaily.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import type { DeviceAuthorizationService } from './deviceAuth.service.js';
import type { PasswordService } from './password.service.js';

export interface PrivacyServiceDependencies {
  userRepository: UserRepository;
  refreshTokenRepository: RefreshTokenRepository;
  deviceRepository: DeviceRepository;
  deviceShareRepository: DeviceShareRepository;
  pairingCodeRepository: PairingCodeRepository;
  consentEventRepository: ConsentEventRepository;
  usageDailyRepository: UsageDailyRepository;
  locationPointRepository: LocationPointRepository;
  deviceAuthService: DeviceAuthorizationService;
  passwordService: PasswordService;
  defaultUsageRetentionDays?: number;
  defaultLocationRetentionDays?: number;
}

export class PrivacyService {
  private readonly userRepository: UserRepository;
  private readonly refreshTokenRepository: RefreshTokenRepository;
  private readonly deviceRepository: DeviceRepository;
  private readonly deviceShareRepository: DeviceShareRepository;
  private readonly pairingCodeRepository: PairingCodeRepository;
  private readonly consentEventRepository: ConsentEventRepository;
  private readonly usageDailyRepository: UsageDailyRepository;
  private readonly locationPointRepository: LocationPointRepository;
  private readonly deviceAuthService: DeviceAuthorizationService;
  private readonly passwordService: PasswordService;
  private readonly defaultUsageRetentionDays: number;
  private readonly defaultLocationRetentionDays: number;

  constructor(deps: PrivacyServiceDependencies) {
    this.userRepository = deps.userRepository;
    this.refreshTokenRepository = deps.refreshTokenRepository;
    this.deviceRepository = deps.deviceRepository;
    this.deviceShareRepository = deps.deviceShareRepository;
    this.pairingCodeRepository = deps.pairingCodeRepository;
    this.consentEventRepository = deps.consentEventRepository;
    this.usageDailyRepository = deps.usageDailyRepository;
    this.locationPointRepository = deps.locationPointRepository;
    this.deviceAuthService = deps.deviceAuthService;
    this.passwordService = deps.passwordService;
    this.defaultUsageRetentionDays = deps.defaultUsageRetentionDays ?? RETENTION_DEFAULTS.usageDays;
    this.defaultLocationRetentionDays =
      deps.defaultLocationRetentionDays ?? RETENTION_DEFAULTS.locationDays;
  }

  async deleteUsageHistory(
    deviceId: string,
    ownerUserId: string,
  ): Promise<DeleteUsageHistoryResponse> {
    await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);
    const deletedCount = await this.usageDailyRepository.deleteByDevice(deviceId);

    await this.consentEventRepository.recordEvent({
      deviceId,
      actorUserId: ownerUserId,
      eventType: 'data_deleted',
      scopes: ['usage'],
    });

    return { deletedCount };
  }

  async deleteDeviceData(deviceId: string, ownerUserId: string): Promise<DeleteDeviceDataResponse> {
    await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);

    const [usageDeletedCount, locationDeletedCount] = await Promise.all([
      this.usageDailyRepository.deleteByDevice(deviceId),
      this.locationPointRepository.deleteByDevice(deviceId),
    ]);

    await this.consentEventRepository.recordEvent({
      deviceId,
      actorUserId: ownerUserId,
      eventType: 'data_deleted',
      scopes: ['usage', 'location'],
    });

    return {
      deviceId,
      usageDeletedCount,
      locationDeletedCount,
    };
  }

  async exportDeviceData(
    deviceId: string,
    ownerUserId: string,
    now: Date = new Date(),
  ): Promise<DeviceExportBundle> {
    const device = await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);
    return this.buildDeviceExportBundle(device, ownerUserId, now);
  }

  async exportAccountData(userId: string, now: Date = new Date()): Promise<AccountExportBundle> {
    const user = await this.userRepository.findActiveById(userId);
    if (!user) {
      throw new UnauthorizedError('User account is not active.');
    }

    const ownedDevices = await this.deviceRepository.findActiveByOwner(userId);
    const devices = await Promise.all(
      ownedDevices.map((device) => this.buildDeviceExportBundle(device, userId, now)),
    );

    const rawViewerShares = await this.deviceShareRepository.listNonRevokedForViewer(userId);
    const sharedDevices = await this.deviceRepository.findActiveByIds(
      rawViewerShares.map((s) => s.deviceId),
    );
    const sharedDeviceById = new Map(sharedDevices.map((d) => [d.id, d]));

    const viewerShares: ViewerShareExportEntry[] = [];
    for (const share of rawViewerShares) {
      const targetDevice = sharedDeviceById.get(share.deviceId);
      if (!targetDevice) {
        continue;
      }
      viewerShares.push({
        deviceId: targetDevice.id,
        deviceLabel: targetDevice.deviceLabel,
        platform: targetDevice.platform,
        share: toDeviceShareSummary(share),
      });
    }

    return {
      exportedAt: now.toISOString(),
      user,
      devices,
      viewerShares,
    };
  }

  async deleteAccount(userId: string, input: DeleteAccountRequest): Promise<DeleteAccountResponse> {
    const authRecord = await this.userRepository.findActiveByIdWithPassword(userId);
    if (!authRecord || authRecord.deletedAt !== null) {
      throw new UnauthorizedError('User account is not active.');
    }

    const passwordMatches = await this.passwordService.verify(
      authRecord.passwordHash,
      input.password,
    );
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid account password.');
    }

    const ownedDevices = await this.deviceRepository.findAllByOwner(userId);
    const ownedDeviceIds = ownedDevices.map((device) => device.id);

    await this.refreshTokenRepository.deleteAllForUser(userId);

    const [deletedUsageRecordsCount, deletedLocationPointsCount, revokedSharesCount] =
      await Promise.all([
        this.usageDailyRepository.deleteByDeviceIds(ownedDeviceIds),
        this.locationPointRepository.deleteByDeviceIds(ownedDeviceIds),
        this.deviceShareRepository.deleteByDevicesOrViewer(ownedDeviceIds, userId),
        this.pairingCodeRepository.deleteByDevicesOrUser(ownedDeviceIds, userId),
        this.consentEventRepository.deleteByDevicesOrActor(ownedDeviceIds, userId),
      ]);

    const deletedDevicesCount = await this.deviceRepository.deleteByIds(ownedDeviceIds);
    await this.userRepository.deleteById(userId);

    return {
      deleted: true,
      deletedDevicesCount,
      deletedUsageRecordsCount,
      deletedLocationPointsCount,
      revokedSharesCount,
    };
  }

  private async buildDeviceExportBundle(
    device: DeviceEntity,
    ownerUserId: string,
    now: Date,
  ): Promise<DeviceExportBundle> {
    await this.consentEventRepository.recordEvent({
      deviceId: device.id,
      actorUserId: ownerUserId,
      eventType: 'data_exported',
      scopes: device.enabledScopes,
    });

    const [shares, consentEvents, usageDaily, locationHistory] = await Promise.all([
      this.deviceShareRepository.listForDeviceWithViewerEmails(device.id),
      this.consentEventRepository.listByDevice(device.id, 500),
      this.usageDailyRepository.listAllForExport(device.id, now),
      this.locationPointRepository.listAllForExport(device.id, now),
    ]);

    return {
      exportedAt: now.toISOString(),
      device: {
        ...device,
        usageRetentionDays: device.usageRetentionDays ?? this.defaultUsageRetentionDays,
        locationRetentionDays: device.locationRetentionDays ?? this.defaultLocationRetentionDays,
        accessRole: 'owner',
      },
      shares,
      consentEvents,
      usageDaily,
      locationHistory,
    };
  }
}
