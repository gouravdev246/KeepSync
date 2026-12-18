import {
  RETENTION_DEFAULTS,
  type ConsentEventRecord,
  type DeviceSummary,
  type RegisterDeviceRequest,
  type ShareScope,
  type UpdateDeviceBatteryRequest,
  type UpdateDeviceRequest,
} from '@togethertrack/shared-types';
import { ForbiddenError } from '../lib/errors.js';
import type { AuthenticatedUser } from '../lib/requestContext.js';
import type { ConsentEventRepository } from '../repositories/consentEvent.repository.js';
import type { DeviceEntity, DeviceRepository } from '../repositories/device.repository.js';
import type { DeviceShareRepository } from '../repositories/deviceShare.repository.js';
import type { LocationPointRepository } from '../repositories/locationPoint.repository.js';
import type { PairingCodeRepository } from '../repositories/pairingCode.repository.js';
import type { UsageDailyRepository } from '../repositories/usageDaily.repository.js';
import type { DeviceAuthorizationService } from './deviceAuth.service.js';

export interface DeviceServiceDependencies {
  deviceRepository: DeviceRepository;
  deviceShareRepository: DeviceShareRepository;
  pairingCodeRepository: PairingCodeRepository;
  consentEventRepository: ConsentEventRepository;
  deviceAuthService: DeviceAuthorizationService;
  usageDailyRepository?: UsageDailyRepository;
  locationPointRepository?: LocationPointRepository;
  defaultUsageRetentionDays?: number;
  defaultLocationRetentionDays?: number;
}

function haveSameScopes(a: readonly ShareScope[], b: readonly ShareScope[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const setB = new Set(b);
  return a.every((scope) => setB.has(scope));
}

function toOwnerDeviceSummary(
  device: DeviceEntity,
  defaultUsageDays: number,
  defaultLocationDays: number,
): DeviceSummary {
  return {
    ...device,
    usageRetentionDays: device.usageRetentionDays ?? defaultUsageDays,
    locationRetentionDays: device.locationRetentionDays ?? defaultLocationDays,
    accessRole: 'owner',
  };
}

export class DeviceService {
  private readonly deviceRepository: DeviceRepository;
  private readonly deviceShareRepository: DeviceShareRepository;
  private readonly pairingCodeRepository: PairingCodeRepository;
  private readonly consentEventRepository: ConsentEventRepository;
  private readonly deviceAuthService: DeviceAuthorizationService;
  private readonly usageDailyRepository?: UsageDailyRepository;
  private readonly locationPointRepository?: LocationPointRepository;
  private readonly defaultUsageRetentionDays: number;
  private readonly defaultLocationRetentionDays: number;

  constructor(deps: DeviceServiceDependencies) {
    this.deviceRepository = deps.deviceRepository;
    this.deviceShareRepository = deps.deviceShareRepository;
    this.pairingCodeRepository = deps.pairingCodeRepository;
    this.consentEventRepository = deps.consentEventRepository;
    this.deviceAuthService = deps.deviceAuthService;
    if (deps.usageDailyRepository !== undefined) {
      this.usageDailyRepository = deps.usageDailyRepository;
    }
    if (deps.locationPointRepository !== undefined) {
      this.locationPointRepository = deps.locationPointRepository;
    }
    this.defaultUsageRetentionDays = deps.defaultUsageRetentionDays ?? RETENTION_DEFAULTS.usageDays;
    this.defaultLocationRetentionDays =
      deps.defaultLocationRetentionDays ?? RETENTION_DEFAULTS.locationDays;
  }

  async registerDevice(
    actor: AuthenticatedUser,
    input: RegisterDeviceRequest,
  ): Promise<DeviceSummary> {
    if (!actor.roles.includes('sharer')) {
      throw new ForbiddenError('A sharer role is required to register a device.');
    }

    const device = await this.deviceRepository.createDevice({
      ownerUserId: actor.userId,
      platform: input.platform,
      deviceLabel: input.deviceLabel,
      appVersion: input.appVersion,
    });

    return toOwnerDeviceSummary(
      device,
      this.defaultUsageRetentionDays,
      this.defaultLocationRetentionDays,
    );
  }

  async listAccessibleDevices(actorUserId: string): Promise<DeviceSummary[]> {
    const ownedDevices = await this.deviceRepository.findActiveByOwner(actorUserId);
    const viewerShares = await this.deviceShareRepository.listNonRevokedForViewer(actorUserId);

    const ownedIds = new Set(ownedDevices.map((d) => d.id));
    const sharedDeviceIds = viewerShares
      .map((share) => share.deviceId)
      .filter((id) => !ownedIds.has(id));
    const sharedDevices = await this.deviceRepository.findActiveByIds(sharedDeviceIds);
    const sharedDeviceById = new Map(sharedDevices.map((d) => [d.id, d]));

    const summaries: DeviceSummary[] = ownedDevices.map((device) =>
      toOwnerDeviceSummary(
        device,
        this.defaultUsageRetentionDays,
        this.defaultLocationRetentionDays,
      ),
    );

    for (const share of viewerShares) {
      const device = sharedDeviceById.get(share.deviceId);
      if (!device) {
        continue;
      }

      const isActiveShare = share.status === 'active';
      summaries.push({
        id: device.id,
        ownerUserId: device.ownerUserId,
        platform: device.platform,
        deviceLabel: device.deviceLabel,
        appVersion: device.appVersion,
        sharingPaused: device.sharingPaused,
        enabledScopes: isActiveShare ? device.enabledScopes : [],
        ...(isActiveShare
          ? {
              usageRetentionDays: device.usageRetentionDays ?? this.defaultUsageRetentionDays,
              locationRetentionDays:
                device.locationRetentionDays ?? this.defaultLocationRetentionDays,
              batteryLevel: device.batteryLevel ?? null,
              batteryCharging: device.batteryCharging ?? null,
              batteryUpdatedAt: device.batteryUpdatedAt ?? null,
            }
          : {}),
        lastSeenAt: isActiveShare ? device.lastSeenAt : null,
        createdAt: device.createdAt,
        unlinkedAt: device.unlinkedAt,
        accessRole: 'viewer',
        viewerShare: {
          shareId: share.id,
          status: share.status,
          scopes: share.scopes,
          consentedAt: share.consentedAt ? share.consentedAt.toISOString() : null,
        },
      });
    }

    return summaries;
  }

  async getDeviceDetails(deviceId: string, actorUserId: string): Promise<DeviceSummary> {
    const auth = await this.deviceAuthService.authorizeDeviceAccess(deviceId, actorUserId);
    if (auth.accessRole === 'owner') {
      return toOwnerDeviceSummary(
        auth.device,
        this.defaultUsageRetentionDays,
        this.defaultLocationRetentionDays,
      );
    }

    return {
      ...auth.device,
      usageRetentionDays: auth.device.usageRetentionDays ?? this.defaultUsageRetentionDays,
      locationRetentionDays: auth.device.locationRetentionDays ?? this.defaultLocationRetentionDays,
      accessRole: 'viewer',
      viewerShare: {
        shareId: auth.share.id,
        status: auth.share.status,
        scopes: auth.share.scopes,
        consentedAt: auth.share.consentedAt ? auth.share.consentedAt.toISOString() : null,
      },
    };
  }

  async updateDevice(
    deviceId: string,
    ownerUserId: string,
    input: UpdateDeviceRequest,
  ): Promise<DeviceSummary> {
    const existing = await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);
    const updated = await this.deviceRepository.updateOwnedDevice(deviceId, ownerUserId, input);
    if (!updated) {
      throw new ForbiddenError('Device could not be updated.');
    }

    if (input.sharingPaused !== undefined && input.sharingPaused !== existing.sharingPaused) {
      await this.consentEventRepository.recordEvent({
        deviceId: updated.id,
        actorUserId: ownerUserId,
        eventType: input.sharingPaused ? 'sharing_paused' : 'sharing_resumed',
        scopes: updated.enabledScopes,
      });
    }

    if (
      input.enabledScopes !== undefined &&
      !haveSameScopes(existing.enabledScopes, updated.enabledScopes)
    ) {
      await this.consentEventRepository.recordEvent({
        deviceId: updated.id,
        actorUserId: ownerUserId,
        eventType: 'scopes_updated',
        scopes: updated.enabledScopes,
      });
    }

    const now = new Date();
    const prevUsageDays = existing.usageRetentionDays ?? this.defaultUsageRetentionDays;
    const nextUsageDays = updated.usageRetentionDays ?? this.defaultUsageRetentionDays;
    const prevLocationDays = existing.locationRetentionDays ?? this.defaultLocationRetentionDays;
    const nextLocationDays = updated.locationRetentionDays ?? this.defaultLocationRetentionDays;

    const usageRetentionChanged =
      input.usageRetentionDays !== undefined && prevUsageDays !== nextUsageDays;
    const locationRetentionChanged =
      input.locationRetentionDays !== undefined && prevLocationDays !== nextLocationDays;

    if (usageRetentionChanged && this.usageDailyRepository) {
      await this.usageDailyRepository.enforceRetentionWindow(updated.id, nextUsageDays, now);
    }

    if (locationRetentionChanged && this.locationPointRepository) {
      await this.locationPointRepository.enforceRetentionWindow(updated.id, nextLocationDays, now);
    }

    if (usageRetentionChanged || locationRetentionChanged) {
      await this.consentEventRepository.recordEvent({
        deviceId: updated.id,
        actorUserId: ownerUserId,
        eventType: 'retention_updated',
        scopes: updated.enabledScopes,
      });
    }

    return toOwnerDeviceSummary(
      updated,
      this.defaultUsageRetentionDays,
      this.defaultLocationRetentionDays,
    );
  }

  async updateDeviceBattery(
    deviceId: string,
    ownerUserId: string,
    input: UpdateDeviceBatteryRequest,
    now: Date = new Date(),
  ): Promise<DeviceSummary> {
    const existing = await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);
    if (existing.sharingPaused) {
      throw new ForbiddenError('Sharing is paused for this device. Resume sharing before syncing.');
    }

    const updated = await this.deviceRepository.updateBatteryStatus(
      deviceId,
      ownerUserId,
      input.batteryLevel,
      input.batteryCharging ?? null,
      now,
    );
    if (!updated) {
      throw new ForbiddenError('Device battery status could not be updated.');
    }

    return toOwnerDeviceSummary(
      updated,
      this.defaultUsageRetentionDays,
      this.defaultLocationRetentionDays,
    );
  }

  async unlinkDevice(deviceId: string, ownerUserId: string): Promise<DeviceSummary> {
    const existing = await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);
    const now = new Date();

    const unlinked = await this.deviceRepository.markUnlinked(deviceId, ownerUserId, now);
    if (!unlinked) {
      throw new ForbiddenError('Device could not be unlinked.');
    }

    await Promise.all([
      this.deviceShareRepository.revokeAllForDevice(deviceId, now),
      this.pairingCodeRepository.invalidateUnusedForDevice(deviceId, now),
      this.consentEventRepository.recordEvent({
        deviceId,
        actorUserId: ownerUserId,
        eventType: 'device_unlinked',
        scopes: existing.enabledScopes,
      }),
    ]);

    return toOwnerDeviceSummary(
      unlinked,
      this.defaultUsageRetentionDays,
      this.defaultLocationRetentionDays,
    );
  }

  async listConsentEvents(deviceId: string, ownerUserId: string): Promise<ConsentEventRecord[]> {
    await this.deviceAuthService.assertOwnerAccess(deviceId, ownerUserId);
    return this.consentEventRepository.listByDevice(deviceId);
  }
}
