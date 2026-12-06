import type {
  UpsertUsageDailyRequest,
  UsageDailyQueryParams,
  UsageDailyRecord,
} from '@togethertrack/shared-types';
import { ForbiddenError, PermissionScopeRequiredError, ValidationError } from '../lib/errors.js';
import type { DeviceRepository } from '../repositories/device.repository.js';
import type { UsageDailyRepository } from '../repositories/usageDaily.repository.js';
import type { DeviceAuthorizationService } from './deviceAuth.service.js';

const MAX_FUTURE_CLOCK_SKEW_MS = 15 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface UsageServiceDependencies {
  usageDailyRepository: UsageDailyRepository;
  deviceRepository: DeviceRepository;
  deviceAuthService: DeviceAuthorizationService;
  usageRetentionDays: number;
}

export class UsageService {
  private readonly usageDailyRepository: UsageDailyRepository;
  private readonly deviceRepository: DeviceRepository;
  private readonly deviceAuthService: DeviceAuthorizationService;
  private readonly usageRetentionDays: number;

  constructor(deps: UsageServiceDependencies) {
    this.usageDailyRepository = deps.usageDailyRepository;
    this.deviceRepository = deps.deviceRepository;
    this.deviceAuthService = deps.deviceAuthService;
    this.usageRetentionDays = deps.usageRetentionDays;
  }

  async upsertDailyUsage(
    deviceId: string,
    actorUserId: string,
    input: UpsertUsageDailyRequest,
    now: Date = new Date(),
  ): Promise<{ summary: UsageDailyRecord; updated: boolean }> {
    const device = await this.deviceAuthService.assertOwnerAccess(deviceId, actorUserId);

    if (device.sharingPaused) {
      throw new ForbiddenError('Sharing is paused for this device. Resume sharing before syncing.');
    }

    if (!device.enabledScopes.includes('usage')) {
      throw new PermissionScopeRequiredError('Usage sharing scope is not enabled for this device.');
    }

    const collectedAtDate = new Date(input.collectedAt);
    if (Number.isNaN(collectedAtDate.getTime())) {
      throw new ValidationError('Invalid collectedAt timestamp.');
    }

    if (collectedAtDate.getTime() > now.getTime() + MAX_FUTURE_CLOCK_SKEW_MS) {
      throw new ValidationError('collectedAt timestamp cannot be in the future.');
    }

    const retentionDays = device.usageRetentionDays ?? this.usageRetentionDays;
    const expiresAt = new Date(collectedAtDate.getTime() + retentionDays * MS_PER_DAY);
    if (expiresAt.getTime() <= now.getTime()) {
      throw new ValidationError(
        `Usage summary timestamp exceeds the ${retentionDays}-day retention window.`,
      );
    }

    const result = await this.usageDailyRepository.upsertDailyUsage({
      deviceId: device.id,
      localDate: input.localDate,
      timezone: input.timezone,
      totalForegroundMinutes: input.totalForegroundMinutes,
      apps: input.apps,
      collectedAt: collectedAtDate,
      uploadedAt: now,
      expiresAt,
    });

    await this.deviceRepository.touchLastSeen(device.id, now);

    return {
      summary: result.record,
      updated: result.updated,
    };
  }

  async listDailyUsage(
    deviceId: string,
    actorUserId: string,
    query: UsageDailyQueryParams,
    now: Date = new Date(),
  ): Promise<{ summaries: UsageDailyRecord[]; retentionDays: number }> {
    const auth = await this.deviceAuthService.authorizeDeviceAccess(deviceId, actorUserId, 'usage');
    const retentionDays = auth.device.usageRetentionDays ?? this.usageRetentionDays;

    const requestedLimit = query.days ?? retentionDays;
    const boundedLimit = Math.min(Math.max(1, requestedLimit), retentionDays);

    const summaries = await this.usageDailyRepository.listByDevice(deviceId, {
      ...(query.from !== undefined ? { fromDate: query.from } : {}),
      ...(query.to !== undefined ? { toDate: query.to } : {}),
      limit: boundedLimit,
      now,
    });

    return {
      summaries,
      retentionDays,
    };
  }
}
