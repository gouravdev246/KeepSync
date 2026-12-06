import mongoose from 'mongoose';
import type {
  DeviceShareStatus,
  DeviceShareSummary,
  ShareScope,
} from '@togethertrack/shared-types';
import { ConflictError } from '../lib/errors.js';
import { DeviceShareModel } from '../models/deviceShare.model.js';
import { UserModel } from '../models/user.model.js';

export interface DeviceShareRecord {
  id: string;
  deviceId: string;
  viewerUserId: string;
  status: DeviceShareStatus;
  scopes: readonly ShareScope[];
  requestedAt: Date;
  consentedAt: Date | null;
  revokedAt: Date | null;
}

export interface UpdateShareFields {
  status?: DeviceShareStatus;
  scopes?: readonly ShareScope[];
  consentedAt?: Date | null;
  revokedAt?: Date | null;
}

function toRecord(doc: {
  _id: mongoose.Types.ObjectId;
  deviceId: mongoose.Types.ObjectId;
  viewerUserId: mongoose.Types.ObjectId;
  status: string;
  scopes: string[];
  requestedAt: Date;
  consentedAt?: Date | null;
  revokedAt?: Date | null;
}): DeviceShareRecord {
  return {
    id: doc._id.toString(),
    deviceId: doc.deviceId.toString(),
    viewerUserId: doc.viewerUserId.toString(),
    status: doc.status as DeviceShareStatus,
    scopes: doc.scopes as ShareScope[],
    requestedAt: doc.requestedAt,
    consentedAt: doc.consentedAt ?? null,
    revokedAt: doc.revokedAt ?? null,
  };
}

export function toDeviceShareSummary(
  record: DeviceShareRecord,
  viewerEmail?: string,
): DeviceShareSummary {
  return {
    id: record.id,
    deviceId: record.deviceId,
    viewerUserId: record.viewerUserId,
    ...(viewerEmail !== undefined ? { viewerEmail } : {}),
    status: record.status,
    scopes: record.scopes,
    requestedAt: record.requestedAt.toISOString(),
    consentedAt: record.consentedAt ? record.consentedAt.toISOString() : null,
    revokedAt: record.revokedAt ? record.revokedAt.toISOString() : null,
  };
}

export class DeviceShareRepository {
  async findByIdAndDevice(shareId: string, deviceId: string): Promise<DeviceShareRecord | null> {
    if (!mongoose.isValidObjectId(shareId) || !mongoose.isValidObjectId(deviceId)) {
      return null;
    }

    const doc = await DeviceShareModel.findOne({ _id: shareId, deviceId }).lean();
    return doc ? toRecord(doc) : null;
  }

  async findByDeviceAndViewer(
    deviceId: string,
    viewerUserId: string,
  ): Promise<DeviceShareRecord | null> {
    if (!mongoose.isValidObjectId(deviceId) || !mongoose.isValidObjectId(viewerUserId)) {
      return null;
    }

    const doc = await DeviceShareModel.findOne({ deviceId, viewerUserId }).lean();
    return doc ? toRecord(doc) : null;
  }

  async countOccupiedSlots(deviceId: string): Promise<number> {
    return DeviceShareModel.countDocuments({
      deviceId,
      status: { $in: ['pending', 'active'] },
    });
  }

  async createOrResetPendingShare(
    deviceId: string,
    viewerUserId: string,
    now: Date,
  ): Promise<DeviceShareRecord> {
    const existing = await this.findByDeviceAndViewer(deviceId, viewerUserId);
    if (existing) {
      if (existing.status === 'pending' || existing.status === 'active') {
        throw new ConflictError(
          'A pairing request or active share already exists for this viewer.',
        );
      }

      const reset = await DeviceShareModel.findOneAndUpdate(
        { _id: existing.id, status: 'revoked' },
        {
          $set: {
            status: 'pending',
            scopes: [],
            requestedAt: now,
            consentedAt: null,
            revokedAt: null,
          },
        },
        { returnDocument: 'after' },
      ).lean();

      if (!reset) {
        throw new ConflictError('Share state changed concurrently. Please try again.');
      }
      return toRecord(reset);
    }

    const created = await DeviceShareModel.create({
      deviceId,
      viewerUserId,
      status: 'pending',
      scopes: [],
      requestedAt: now,
    });
    return toRecord(created);
  }

  async listForDeviceWithViewerEmails(deviceId: string): Promise<DeviceShareSummary[]> {
    const docs = await DeviceShareModel.find({ deviceId }).sort({ requestedAt: -1 }).lean();
    if (docs.length === 0) {
      return [];
    }

    const viewerIds = docs.map((d) => d.viewerUserId);
    const users = await UserModel.find({ _id: { $in: viewerIds } })
      .select('email')
      .lean();
    const emailById = new Map(users.map((u) => [u._id.toString(), u.email]));

    return docs.map((doc) => {
      const record = toRecord(doc);
      return toDeviceShareSummary(record, emailById.get(record.viewerUserId));
    });
  }

  async listNonRevokedForViewer(viewerUserId: string): Promise<DeviceShareRecord[]> {
    if (!mongoose.isValidObjectId(viewerUserId)) {
      return [];
    }

    const docs = await DeviceShareModel.find({
      viewerUserId,
      status: { $in: ['pending', 'active'] },
    })
      .sort({ requestedAt: -1 })
      .lean();

    return docs.map(toRecord);
  }

  async updateNonRevokedShare(
    shareId: string,
    deviceId: string,
    patch: UpdateShareFields,
  ): Promise<DeviceShareRecord | null> {
    if (!mongoose.isValidObjectId(shareId) || !mongoose.isValidObjectId(deviceId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (patch.status !== undefined) updateSet['status'] = patch.status;
    if (patch.scopes !== undefined) updateSet['scopes'] = [...patch.scopes];
    if (patch.consentedAt !== undefined) updateSet['consentedAt'] = patch.consentedAt;
    if (patch.revokedAt !== undefined) updateSet['revokedAt'] = patch.revokedAt;

    const updated = await DeviceShareModel.findOneAndUpdate(
      { _id: shareId, deviceId, status: { $ne: 'revoked' } },
      { $set: updateSet },
      { returnDocument: 'after' },
    ).lean();

    return updated ? toRecord(updated) : null;
  }

  async revokeAllForDevice(deviceId: string, revokedAt: Date): Promise<number> {
    const res = await DeviceShareModel.updateMany(
      { deviceId, status: { $in: ['pending', 'active'] } },
      { $set: { status: 'revoked', revokedAt } },
    );
    return res.modifiedCount;
  }

  async deleteByDevicesOrViewer(
    ownedDeviceIds: readonly string[],
    viewerUserId: string,
  ): Promise<number> {
    const validDeviceIds = ownedDeviceIds.filter((id) => mongoose.isValidObjectId(id));
    const orClauses: Record<string, unknown>[] = [];
    if (validDeviceIds.length > 0) {
      orClauses.push({ deviceId: { $in: validDeviceIds } });
    }
    if (mongoose.isValidObjectId(viewerUserId)) {
      orClauses.push({ viewerUserId });
    }
    if (orClauses.length === 0) {
      return 0;
    }

    const res = await DeviceShareModel.deleteMany({ $or: orClauses });
    return res.deletedCount ?? 0;
  }
}
