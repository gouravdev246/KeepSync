import mongoose from 'mongoose';
import type { UsageAppEntry, UsageDailyRecord } from '@togethertrack/shared-types';
import { isMongoDuplicateKeyError } from '../lib/errors.js';
import { UsageDailyModel } from '../models/usageDaily.model.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface UpsertUsageDailyInput {
  deviceId: string;
  localDate: string;
  timezone: string;
  totalForegroundMinutes: number;
  apps: readonly UsageAppEntry[];
  collectedAt: Date;
  uploadedAt: Date;
  expiresAt: Date;
}

export interface ListUsageDailyOptions {
  fromDate?: string;
  toDate?: string;
  limit: number;
  now: Date;
}

function toUsageDailyRecord(doc: {
  _id: mongoose.Types.ObjectId;
  deviceId: mongoose.Types.ObjectId;
  localDate: string;
  timezone: string;
  totalForegroundMinutes: number;
  apps: ReadonlyArray<{
    packageName: string;
    displayName: string;
    foregroundMinutes: number;
  }>;
  collectedAt: Date;
  uploadedAt: Date;
}): UsageDailyRecord {
  return {
    id: doc._id.toString(),
    deviceId: doc.deviceId.toString(),
    localDate: doc.localDate,
    timezone: doc.timezone,
    totalForegroundMinutes: doc.totalForegroundMinutes,
    apps: doc.apps.map((entry) => ({
      packageName: entry.packageName,
      displayName: entry.displayName,
      foregroundMinutes: entry.foregroundMinutes,
    })),
    collectedAt: doc.collectedAt.toISOString(),
    uploadedAt: doc.uploadedAt.toISOString(),
  };
}

export class UsageDailyRepository {
  async upsertDailyUsage(
    input: UpsertUsageDailyInput,
  ): Promise<{ record: UsageDailyRecord; updated: boolean }> {
    const existing = await UsageDailyModel.findOne({
      deviceId: input.deviceId,
      localDate: input.localDate,
    }).lean();

    if (existing && existing.collectedAt.getTime() > input.collectedAt.getTime()) {
      return {
        record: toUsageDailyRecord(existing),
        updated: false,
      };
    }

    const updatePayload = {
      timezone: input.timezone,
      totalForegroundMinutes: input.totalForegroundMinutes,
      apps: input.apps.map((entry) => ({
        packageName: entry.packageName,
        displayName: entry.displayName,
        foregroundMinutes: entry.foregroundMinutes,
      })),
      collectedAt: input.collectedAt,
      uploadedAt: input.uploadedAt,
      expiresAt: input.expiresAt,
    };

    try {
      const saved = await UsageDailyModel.findOneAndUpdate(
        { deviceId: input.deviceId, localDate: input.localDate },
        { $set: updatePayload },
        { upsert: true, returnDocument: 'after' },
      ).lean();

      if (!saved) {
        throw new Error('Failed to upsert daily usage summary.');
      }

      return {
        record: toUsageDailyRecord(saved),
        updated: true,
      };
    } catch (err) {
      if (!isMongoDuplicateKeyError(err)) {
        throw err;
      }

      const concurrent = await UsageDailyModel.findOne({
        deviceId: input.deviceId,
        localDate: input.localDate,
      }).lean();
      if (!concurrent) {
        throw err;
      }

      if (concurrent.collectedAt.getTime() > input.collectedAt.getTime()) {
        return {
          record: toUsageDailyRecord(concurrent),
          updated: false,
        };
      }

      const resolved = await UsageDailyModel.findOneAndUpdate(
        { deviceId: input.deviceId, localDate: input.localDate },
        { $set: updatePayload },
        { returnDocument: 'after' },
      ).lean();

      return {
        record: toUsageDailyRecord(resolved ?? concurrent),
        updated: resolved !== null,
      };
    }
  }

  async listByDevice(
    deviceId: string,
    options: ListUsageDailyOptions,
  ): Promise<UsageDailyRecord[]> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return [];
    }

    const filter: Record<string, unknown> = {
      deviceId,
      expiresAt: { $gt: options.now },
    };

    if (options.fromDate !== undefined || options.toDate !== undefined) {
      const dateRange: Record<string, string> = {};
      if (options.fromDate !== undefined) dateRange['$gte'] = options.fromDate;
      if (options.toDate !== undefined) dateRange['$lte'] = options.toDate;
      filter['localDate'] = dateRange;
    }

    const docs = await UsageDailyModel.find(filter)
      .sort({ localDate: -1 })
      .limit(options.limit)
      .lean();

    // Return chronologically ascending so dashboard daily/weekly charts plot left-to-right.
    return docs.reverse().map(toUsageDailyRecord);
  }

  async listAllForExport(deviceId: string, now: Date): Promise<UsageDailyRecord[]> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return [];
    }

    const docs = await UsageDailyModel.find({
      deviceId,
      expiresAt: { $gt: now },
    })
      .sort({ localDate: 1 })
      .lean();
    return docs.map(toUsageDailyRecord);
  }

  async deleteByDevice(deviceId: string): Promise<number> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return 0;
    }

    const res = await UsageDailyModel.deleteMany({ deviceId });
    return res.deletedCount ?? 0;
  }

  async deleteByDeviceIds(deviceIds: readonly string[]): Promise<number> {
    const validIds = deviceIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return 0;
    }

    const res = await UsageDailyModel.deleteMany({ deviceId: { $in: validIds } });
    return res.deletedCount ?? 0;
  }

  async deleteExpired(now: Date): Promise<number> {
    const res = await UsageDailyModel.deleteMany({ expiresAt: { $lte: now } });
    return res.deletedCount ?? 0;
  }

  async enforceRetentionWindow(
    deviceId: string,
    retentionDays: number,
    now: Date,
  ): Promise<number> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return 0;
    }

    const cutoff = new Date(now.getTime() - retentionDays * MS_PER_DAY);
    const deleted = await UsageDailyModel.deleteMany({
      deviceId,
      collectedAt: { $lte: cutoff },
    });

    const remaining = await UsageDailyModel.find({ deviceId }).select('_id collectedAt').lean();
    if (remaining.length > 0) {
      await UsageDailyModel.bulkWrite(
        remaining.map((doc) => ({
          updateOne: {
            filter: { _id: doc._id },
            update: {
              $set: {
                expiresAt: new Date(doc.collectedAt.getTime() + retentionDays * MS_PER_DAY),
              },
            },
          },
        })),
      );
    }

    return deleted.deletedCount ?? 0;
  }
}
