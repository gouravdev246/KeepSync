import { SHARE_SCOPES, type ShareScope } from '@togethertrack/shared-types';
import { ForbiddenError, NotFoundError, PermissionScopeRequiredError } from '../lib/errors.js';
import type { DeviceEntity, DeviceRepository } from '../repositories/device.repository.js';
import type {
  DeviceShareRecord,
  DeviceShareRepository,
} from '../repositories/deviceShare.repository.js';

export type AuthorizedDeviceContext =
  | {
      accessRole: 'owner';
      device: DeviceEntity;
      effectiveScopes: readonly ShareScope[];
    }
  | {
      accessRole: 'viewer';
      device: DeviceEntity;
      share: DeviceShareRecord;
      effectiveScopes: readonly ShareScope[];
    };

export class DeviceAuthorizationService {
  private readonly deviceRepository: DeviceRepository;
  private readonly deviceShareRepository: DeviceShareRepository;

  constructor(deviceRepository: DeviceRepository, deviceShareRepository: DeviceShareRepository) {
    this.deviceRepository = deviceRepository;
    this.deviceShareRepository = deviceShareRepository;
  }

  async assertOwnerAccess(deviceId: string, actorUserId: string): Promise<DeviceEntity> {
    const device = await this.deviceRepository.findById(deviceId);
    if (!device) {
      throw new NotFoundError('Device not found.');
    }

    if (device.ownerUserId !== actorUserId) {
      throw new ForbiddenError('Only the device owner can perform this action.');
    }

    if (device.unlinkedAt !== null) {
      throw new NotFoundError('Device has been unlinked.');
    }

    return device;
  }

  async authorizeDeviceAccess(
    deviceId: string,
    actorUserId: string,
    requiredScope?: ShareScope,
  ): Promise<AuthorizedDeviceContext> {
    const device = await this.deviceRepository.findById(deviceId);
    if (!device) {
      throw new NotFoundError('Device not found.');
    }

    if (device.ownerUserId === actorUserId) {
      if (device.unlinkedAt !== null) {
        throw new NotFoundError('Device has been unlinked.');
      }
      return {
        accessRole: 'owner',
        device,
        effectiveScopes: SHARE_SCOPES,
      };
    }

    const share = await this.deviceShareRepository.findByDeviceAndViewer(deviceId, actorUserId);
    if (!share || share.status !== 'active' || device.unlinkedAt !== null) {
      throw new ForbiddenError('You do not have active viewer access to this device.');
    }

    if (requiredScope && !share.scopes.includes(requiredScope)) {
      throw new PermissionScopeRequiredError('This viewer is not authorized to access this data.');
    }

    return {
      accessRole: 'viewer',
      device,
      share,
      effectiveScopes: share.scopes,
    };
  }
}
