import type {
  CreateLocationPointRequest,
  DeleteLocationHistoryResponse,
  LocationHistoryQueryParams,
  LocationPointRecord,
} from '@togethertrack/shared-types';
import { ForbiddenError, PermissionScopeRequiredError, ValidationError } from '../lib/errors.js';
import type { ConsentEventRepository } from '../repositories/consentEvent.repository.js';
import type { DeviceRepository } from '../repositories/device.repository.js';
import type { LocationPointRepository } from '../repositories/locationPoint.repository.js';
import type { DeviceAuthorizationService } from './deviceAuth.service.js';

const MAX_FUTURE_CLOCK_SKEW_MS = 15 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_HISTORY_LIMIT = 100;

export interface LocationServiceDependencies {
  locationPointRepository: LocationPointRepository;
  deviceRepository: DeviceRepository;
  deviceAuthService: DeviceAuthorizationService;
  locationRetentionDays: number;
  consentEventRepository?: ConsentEventRepository;
}

export class LocationService {
  private readonly locationPointRepository: LocationPointRepository;
  private readonly deviceRepository: DeviceRepository;
  private readonly deviceAuthService: DeviceAuthorizationService;
  private readonly locationRetentionDays: number;
  private readonly consentEventRepository?: ConsentEventRepository;

  constructor(deps: LocationServiceDependencies) {
    this.locationPointRepository = deps.locationPointRepository;
    this.deviceRepository = deps.deviceRepository;
    this.deviceAuthService = deps.deviceAuthService;
    this.locationRetentionDays = deps.locationRetentionDays;
    if (deps.consentEventRepository !== undefined) {
      this.consentEventRepository = deps.consentEventRepository;
    }
  }

  async recordLocationPoint(
    deviceId: string,
    actorUserId: string,
    input: CreateLocationPointRequest,
    now: Date = new Date(),
  ): Promise<{ point: LocationPointRecord; created: boolean }> {
    const device = await this.deviceAuthService.assertOwnerAccess(deviceId, actorUserId);

    if (device.sharingPaused) {
      throw new ForbiddenError('Sharing is paused for this device. Resume sharing before syncing.');
    }

    if (!device.enabledScopes.includes('location')) {
      throw new PermissionScopeRequiredError(
        'Optional location sharing scope is not enabled for this device.',
      );
    }

    const recordedAtDate = new Date(input.recordedAt);
    if (Number.isNaN(recordedAtDate.getTime())) {
      throw new ValidationError('Invalid recordedAt timestamp.');
    }

    if (recordedAtDate.getTime() > now.getTime() + MAX_FUTURE_CLOCK_SKEW_MS) {
      throw new ValidationError('recordedAt timestamp cannot be in the future.');
    }

    const retentionDays = device.locationRetentionDays ?? this.locationRetentionDays;
    const expiresAt = new Date(recordedAtDate.getTime() + retentionDays * MS_PER_DAY);
    if (expiresAt.getTime() <= now.getTime()) {
      throw new ValidationError(
        `Location point timestamp exceeds the ${retentionDays}-day retention window.`,
      );
    }

    const saved = await this.locationPointRepository.upsertPoint({
      deviceId: device.id,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      recordedAt: recordedAtDate,
      uploadedAt: now,
      expiresAt,
    });

    await this.deviceRepository.touchLastSeen(device.id, now);
    return saved;
  }

  async listLocationHistory(
    deviceId: string,
    actorUserId: string,
    query: LocationHistoryQueryParams,
    now: Date = new Date(),
  ): Promise<{ points: LocationPointRecord[]; retentionDays: number }> {
    const auth = await this.deviceAuthService.authorizeDeviceAccess(
      deviceId,
      actorUserId,
      'location',
    );
    const retentionDays = auth.device.locationRetentionDays ?? this.locationRetentionDays;

    const retentionCutoff = new Date(now.getTime() - retentionDays * MS_PER_DAY);
    const requestedFrom = query.from ? new Date(query.from) : retentionCutoff;
    const effectiveFrom =
      requestedFrom.getTime() > retentionCutoff.getTime() ? requestedFrom : retentionCutoff;

    const points = await this.locationPointRepository.listByDevice(deviceId, {
      from: effectiveFrom,
      ...(query.to !== undefined ? { to: new Date(query.to) } : {}),
      limit: query.limit ?? DEFAULT_HISTORY_LIMIT,
      now,
    });

    return {
      points,
      retentionDays,
    };
  }

  async deleteLocationHistory(
    deviceId: string,
    actorUserId: string,
  ): Promise<DeleteLocationHistoryResponse> {
    await this.deviceAuthService.assertOwnerAccess(deviceId, actorUserId);
    const deletedCount = await this.locationPointRepository.deleteByDevice(deviceId);
    if (this.consentEventRepository) {
      await this.consentEventRepository.recordEvent({
        deviceId,
        actorUserId,
        eventType: 'data_deleted',
        scopes: ['location'],
      });
    }
    return { deletedCount };
  }
}
