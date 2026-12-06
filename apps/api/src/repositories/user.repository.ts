import mongoose from 'mongoose';
import type { PublicUser, UserRole } from '@togethertrack/shared-types';
import { ConflictError, isMongoDuplicateKeyError } from '../lib/errors.js';
import { UserModel } from '../models/user.model.js';

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  roles: readonly UserRole[];
}

export interface UserAuthRecord {
  user: PublicUser;
  passwordHash: string;
  deletedAt: Date | null;
}

function toPublicUser(doc: {
  _id: mongoose.Types.ObjectId;
  email: string;
  roles: string[];
  createdAt: Date;
}): PublicUser {
  return {
    id: doc._id.toString(),
    email: doc.email,
    roles: doc.roles as UserRole[],
    createdAt: doc.createdAt.toISOString(),
  };
}

export class UserRepository {
  async createUser(input: CreateUserInput): Promise<PublicUser> {
    try {
      const created = await UserModel.create({
        email: input.email,
        passwordHash: input.passwordHash,
        roles: [...input.roles],
      });
      return toPublicUser(created);
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        throw new ConflictError('An account with this email already exists.');
      }
      throw err;
    }
  }

  async findByEmailWithPassword(email: string): Promise<UserAuthRecord | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const doc = await UserModel.findOne({ email: normalizedEmail }).select('+passwordHash').lean();
    if (!doc) {
      return null;
    }

    return {
      user: toPublicUser(doc),
      passwordHash: doc.passwordHash,
      deletedAt: doc.deletedAt ?? null,
    };
  }

  async findActiveById(userId: string): Promise<PublicUser | null> {
    if (!mongoose.isValidObjectId(userId)) {
      return null;
    }

    const doc = await UserModel.findOne({ _id: userId, deletedAt: null }).lean();
    if (!doc) {
      return null;
    }

    return toPublicUser(doc);
  }

  async findActiveByIdWithPassword(userId: string): Promise<UserAuthRecord | null> {
    if (!mongoose.isValidObjectId(userId)) {
      return null;
    }

    const doc = await UserModel.findOne({ _id: userId, deletedAt: null })
      .select('+passwordHash')
      .lean();
    if (!doc) {
      return null;
    }

    return {
      user: toPublicUser(doc),
      passwordHash: doc.passwordHash,
      deletedAt: doc.deletedAt ?? null,
    };
  }

  async deleteById(userId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(userId)) {
      return false;
    }

    const res = await UserModel.deleteOne({ _id: userId });
    return (res.deletedCount ?? 0) > 0;
  }
}
