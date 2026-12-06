import mongoose from 'mongoose';
import type { ConsentEventRecord, ConsentEventType, ShareScope } from '@togethertrack/shared-types';
import { ConsentEventModel } from '../models/consentEvent.model.js';

export interface RecordConsentEventInput {
  deviceId: string;
  shareId?: string | null;
  actorUserId: string;
  targetViewerUserId?: string | null;
  eventType: ConsentEventType;
  scopes: readonly ShareScope[];
}

function toRecord(doc: {
  _id: mongoose.Types.ObjectId;
  deviceId: mongoose.Types.ObjectId;
  shareId?: mongoose.Types.ObjectId | null;
  actorUserId: mongoose.Types.ObjectId;
  targetViewerUserId?: mongoose.Types.ObjectId | null;
  eventType: string;
  scopes: string[];
  createdAt: Date;
}): ConsentEventRecord {
  return {
    id: doc._id.toString(),
    deviceId: doc.deviceId.toString(),
    shareId: doc.shareId ? doc.shareId.toString() : null,
    actorUserId: doc.actorUserId.toString(),
    targetViewerUserId: doc.targetViewerUserId ? doc.targetViewerUserId.toString() : null,
    eventType: doc.eventType as ConsentEventType,
    scopes: doc.scopes as ShareScope[],
    createdAt: doc.createdAt.toISOString(),
  };
}

export class ConsentEventRepository {
  async recordEvent(input: RecordConsentEventInput): Promise<ConsentEventRecord> {
    const created = await ConsentEventModel.create({
      deviceId: input.deviceId,
      shareId: input.shareId ?? null,
      actorUserId: input.actorUserId,
      targetViewerUserId: input.targetViewerUserId ?? null,
      eventType: input.eventType,
      scopes: [...input.scopes],
    });
    return toRecord(created);
  }

  async listByDevice(deviceId: string, limit = 100): Promise<ConsentEventRecord[]> {
    const docs = await ConsentEventModel.find({ deviceId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean();
    return docs.map(toRecord);
  }

  async deleteByDevicesOrActor(deviceIds: readonly string[], userId: string): Promise<number> {
    const validDeviceIds = deviceIds.filter((id) => mongoose.isValidObjectId(id));
    const orClauses: Record<string, unknown>[] = [];
    if (validDeviceIds.length > 0) {
      orClauses.push({ deviceId: { $in: validDeviceIds } });
    }
    if (mongoose.isValidObjectId(userId)) {
      orClauses.push({ actorUserId: userId }, { targetViewerUserId: userId });
    }
    if (orClauses.length === 0) {
      return 0;
    }

    const res = await ConsentEventModel.deleteMany({ $or: orClauses });
    return res.deletedCount ?? 0;
  }
}
