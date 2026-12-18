import mongoose from 'mongoose';
import type { DevicePlatform, ShareScope } from '@togethertrack/shared-types';
import { DeviceModel } from '../models/device.model.js';

export interface DeviceEntity {
  id: string;
  ownerUserId: string;
  platform: DevicePlatform;
  deviceLabel: string;
  appVersion: string;
  sharingPaused: boolean;
  enabledScopes: readonly ShareScope[];
  usageRetentionDays?: number;
  locationRetentionDays?: number;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
  batteryUpdatedAt?: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  unlinkedAt: string | null;
}

export interface CreateDeviceInput {
  ownerUserId: string;
  platform: DevicePlatform;
  deviceLabel: string;
  appVersion: string;
}

export interface UpdateOwnedDeviceInput {
  deviceLabel?: string;
  appVersion?: string;
  sharingPaused?: boolean;
  enabledScopes?: readonly ShareScope[];
  usageRetentionDays?: number;
  locationRetentionDays?: number;
}

function toDeviceEntity(doc: {
  _id: mongoose.Types.ObjectId;
  ownerUserId: mongoose.Types.ObjectId;
  platform: string;
  deviceLabel: string;
  appVersion: string;
  sharingPaused: boolean;
  enabledScopes: string[];
  usageRetentionDays?: number | null;
  locationRetentionDays?: number | null;
  batteryLevel?: number | null;
  batteryCharging?: boolean | null;
  batteryUpdatedAt?: Date | null;
  lastSeenAt?: Date | null;
  createdAt: Date;
  unlinkedAt?: Date | null;
}): DeviceEntity {
  return {
    id: doc._id.toString(),
    ownerUserId: doc.ownerUserId.toString(),
    platform: doc.platform as DevicePlatform,
    deviceLabel: doc.deviceLabel,
    appVersion: doc.appVersion,
    sharingPaused: doc.sharingPaused,
    enabledScopes: doc.enabledScopes as ShareScope[],
    ...(doc.usageRetentionDays !== null && doc.usageRetentionDays !== undefined
      ? { usageRetentionDays: doc.usageRetentionDays }
      : {}),
    ...(doc.locationRetentionDays !== null && doc.locationRetentionDays !== undefined
      ? { locationRetentionDays: doc.locationRetentionDays }
      : {}),
    batteryLevel: doc.batteryLevel ?? null,
    batteryCharging: doc.batteryCharging ?? null,
    batteryUpdatedAt: doc.batteryUpdatedAt ? doc.batteryUpdatedAt.toISOString() : null,
    lastSeenAt: doc.lastSeenAt ? doc.lastSeenAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    unlinkedAt: doc.unlinkedAt ? doc.unlinkedAt.toISOString() : null,
  };
}

export class DeviceRepository {
  async createDevice(input: CreateDeviceInput): Promise<DeviceEntity> {
    const created = await DeviceModel.create({
      ownerUserId: input.ownerUserId,
      platform: input.platform,
      deviceLabel: input.deviceLabel,
      appVersion: input.appVersion,
      sharingPaused: false,
      enabledScopes: [],
    });
    return toDeviceEntity(created);
  }

  async findById(deviceId: string): Promise<DeviceEntity | null> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return null;
    }

    const doc = await DeviceModel.findById(deviceId).lean();
    return doc ? toDeviceEntity(doc) : null;
  }

  async findActiveByOwner(ownerUserId: string): Promise<DeviceEntity[]> {
    if (!mongoose.isValidObjectId(ownerUserId)) {
      return [];
    }

    const docs = await DeviceModel.find({ ownerUserId, unlinkedAt: null })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(toDeviceEntity);
  }

  async findActiveByIds(deviceIds: readonly string[]): Promise<DeviceEntity[]> {
    const validIds = deviceIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return [];
    }

    const docs = await DeviceModel.find({ _id: { $in: validIds }, unlinkedAt: null })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(toDeviceEntity);
  }

  async updateOwnedDevice(
    deviceId: string,
    ownerUserId: string,
    patch: UpdateOwnedDeviceInput,
  ): Promise<DeviceEntity | null> {
    if (!mongoose.isValidObjectId(deviceId) || !mongoose.isValidObjectId(ownerUserId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (patch.deviceLabel !== undefined) updateSet['deviceLabel'] = patch.deviceLabel;
    if (patch.appVersion !== undefined) updateSet['appVersion'] = patch.appVersion;
    if (patch.sharingPaused !== undefined) updateSet['sharingPaused'] = patch.sharingPaused;
    if (patch.enabledScopes !== undefined) updateSet['enabledScopes'] = [...patch.enabledScopes];
    if (patch.usageRetentionDays !== undefined) {
      updateSet['usageRetentionDays'] = patch.usageRetentionDays;
    }
    if (patch.locationRetentionDays !== undefined) {
      updateSet['locationRetentionDays'] = patch.locationRetentionDays;
    }

    const updated = await DeviceModel.findOneAndUpdate(
      { _id: deviceId, ownerUserId, unlinkedAt: null },
      { $set: updateSet },
      { returnDocument: 'after' },
    ).lean();

    return updated ? toDeviceEntity(updated) : null;
  }

  async markUnlinked(
    deviceId: string,
    ownerUserId: string,
    unlinkedAt: Date,
  ): Promise<DeviceEntity | null> {
    if (!mongoose.isValidObjectId(deviceId) || !mongoose.isValidObjectId(ownerUserId)) {
      return null;
    }

    const updated = await DeviceModel.findOneAndUpdate(
      { _id: deviceId, ownerUserId, unlinkedAt: null },
      {
        $set: {
          unlinkedAt,
          sharingPaused: true,
          enabledScopes: [],
        },
      },
      { returnDocument: 'after' },
    ).lean();

    return updated ? toDeviceEntity(updated) : null;
  }

  async touchLastSeen(deviceId: string, seenAt: Date): Promise<void> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return;
    }

    await DeviceModel.updateOne(
      {
        _id: deviceId,
        unlinkedAt: null,
        $or: [{ lastSeenAt: null }, { lastSeenAt: { $lt: seenAt } }],
      },
      { $set: { lastSeenAt: seenAt } },
    );
  }

  async updateBatteryStatus(
    deviceId: string,
    ownerUserId: string,
    batteryLevel: number,
    batteryCharging: boolean | null,
    recordedAt: Date,
  ): Promise<DeviceEntity | null> {
    if (!mongoose.isValidObjectId(deviceId) || !mongoose.isValidObjectId(ownerUserId)) {
      return null;
    }

    const updated = await DeviceModel.findOneAndUpdate(
      { _id: deviceId, ownerUserId, unlinkedAt: null },
      {
        $set: {
          batteryLevel,
          batteryCharging,
          batteryUpdatedAt: recordedAt,
          lastSeenAt: recordedAt,
        },
      },
      { returnDocument: 'after' },
    ).lean();

    return updated ? toDeviceEntity(updated) : null;
  }

  async findAllByOwner(ownerUserId: string): Promise<DeviceEntity[]> {
    if (!mongoose.isValidObjectId(ownerUserId)) {
      return [];
    }

    const docs = await DeviceModel.find({ ownerUserId }).sort({ createdAt: -1 }).lean();
    return docs.map(toDeviceEntity);
  }

  async deleteByIds(deviceIds: readonly string[]): Promise<number> {
    const validIds = deviceIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return 0;
    }

    const res = await DeviceModel.deleteMany({ _id: { $in: validIds } });
    return res.deletedCount ?? 0;
  }
}
