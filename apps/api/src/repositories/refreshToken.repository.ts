import mongoose from 'mongoose';
import { RefreshTokenModel } from '../models/refreshToken.model.js';

export interface CreateRefreshTokenInput {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByTokenHash: string | null;
}

function toRecord(doc: {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  replacedByTokenHash?: string | null;
}): RefreshTokenRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    familyId: doc.familyId,
    tokenHash: doc.tokenHash,
    expiresAt: doc.expiresAt,
    revokedAt: doc.revokedAt ?? null,
    replacedByTokenHash: doc.replacedByTokenHash ?? null,
  };
}

export class RefreshTokenRepository {
  async createToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    const created = await RefreshTokenModel.create({
      userId: input.userId,
      familyId: input.familyId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    });
    return toRecord(created);
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const doc = await RefreshTokenModel.findOne({ tokenHash }).lean();
    return doc ? toRecord(doc) : null;
  }

  async markRotatedAtomically(
    tokenHash: string,
    replacedByTokenHash: string,
    revokedAt: Date,
  ): Promise<RefreshTokenRecord | null> {
    const updated = await RefreshTokenModel.findOneAndUpdate(
      { tokenHash, revokedAt: null },
      { $set: { revokedAt, replacedByTokenHash } },
      { returnDocument: 'after' },
    ).lean();

    return updated ? toRecord(updated) : null;
  }

  async revokeFamily(familyId: string, revokedAt: Date): Promise<void> {
    await RefreshTokenModel.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt } });
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<void> {
    await RefreshTokenModel.updateMany({ userId, revokedAt: null }, { $set: { revokedAt } });
  }

  async deleteExpired(now: Date): Promise<number> {
    const res = await RefreshTokenModel.deleteMany({ expiresAt: { $lte: now } });
    return res.deletedCount ?? 0;
  }

  async deleteAllForUser(userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(userId)) {
      return 0;
    }

    const res = await RefreshTokenModel.deleteMany({ userId });
    return res.deletedCount ?? 0;
  }
}
