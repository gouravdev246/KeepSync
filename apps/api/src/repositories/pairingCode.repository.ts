import mongoose from 'mongoose';
import { PairingCodeModel } from '../models/pairingCode.model.js';

export interface PairingCodeRecord {
  id: string;
  deviceId: string;
  createdByUserId: string;
  codeHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  usedByUserId: string | null;
}

export interface CreatePairingCodeInput {
  deviceId: string;
  createdByUserId: string;
  codeHash: string;
  expiresAt: Date;
}

function toRecord(doc: {
  _id: mongoose.Types.ObjectId;
  deviceId: mongoose.Types.ObjectId;
  createdByUserId: mongoose.Types.ObjectId;
  codeHash: string;
  expiresAt: Date;
  usedAt?: Date | null;
  usedByUserId?: mongoose.Types.ObjectId | null;
}): PairingCodeRecord {
  return {
    id: doc._id.toString(),
    deviceId: doc.deviceId.toString(),
    createdByUserId: doc.createdByUserId.toString(),
    codeHash: doc.codeHash,
    expiresAt: doc.expiresAt,
    usedAt: doc.usedAt ?? null,
    usedByUserId: doc.usedByUserId ? doc.usedByUserId.toString() : null,
  };
}

export class PairingCodeRepository {
  async createCode(input: CreatePairingCodeInput): Promise<PairingCodeRecord> {
    const created = await PairingCodeModel.create({
      deviceId: input.deviceId,
      createdByUserId: input.createdByUserId,
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
    });
    return toRecord(created);
  }

  async findByCodeHash(codeHash: string): Promise<PairingCodeRecord | null> {
    const doc = await PairingCodeModel.findOne({ codeHash }).lean();
    return doc ? toRecord(doc) : null;
  }

  async consumeAtomically(
    codeHash: string,
    usedByUserId: string,
    now: Date,
  ): Promise<PairingCodeRecord | null> {
    const updated = await PairingCodeModel.findOneAndUpdate(
      { codeHash, usedAt: null, expiresAt: { $gt: now } },
      { $set: { usedAt: now, usedByUserId } },
      { returnDocument: 'after' },
    ).lean();

    return updated ? toRecord(updated) : null;
  }

  async invalidateUnusedForDevice(deviceId: string, now: Date): Promise<void> {
    await PairingCodeModel.updateMany({ deviceId, usedAt: null }, { $set: { usedAt: now } });
  }

  async deleteExpired(now: Date): Promise<number> {
    const res = await PairingCodeModel.deleteMany({ expiresAt: { $lte: now } });
    return res.deletedCount ?? 0;
  }

  async deleteByDevicesOrUser(deviceIds: readonly string[], userId: string): Promise<number> {
    const validDeviceIds = deviceIds.filter((id) => mongoose.isValidObjectId(id));
    const orClauses: Record<string, unknown>[] = [];
    if (validDeviceIds.length > 0) {
      orClauses.push({ deviceId: { $in: validDeviceIds } });
    }
    if (mongoose.isValidObjectId(userId)) {
      orClauses.push({ createdByUserId: userId }, { usedByUserId: userId });
    }
    if (orClauses.length === 0) {
      return 0;
    }

    const res = await PairingCodeModel.deleteMany({ $or: orClauses });
    return res.deletedCount ?? 0;
  }
}
