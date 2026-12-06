import mongoose from 'mongoose';
import type { LocationPointRecord } from '@togethertrack/shared-types';
import { isMongoDuplicateKeyError } from '../lib/errors.js';
import { LocationPointModel } from '../models/locationPoint.model.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface CreateLocationPointInput {
  deviceId: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  recordedAt: Date;
  uploadedAt: Date;
  expiresAt: Date;
}

export interface ListLocationPointsOptions {
  from?: Date;
  to?: Date;
  limit: number;
  now: Date;
}

function toLocationPointRecord(doc: {
  _id: mongoose.Types.ObjectId;
  deviceId: mongoose.Types.ObjectId;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  recordedAt: Date;
  uploadedAt: Date;
}): LocationPointRecord {
  return {
    id: doc._id.toString(),
    deviceId: doc.deviceId.toString(),
    latitude: doc.latitude,
    longitude: doc.longitude,
    accuracyMeters: doc.accuracyMeters,
    recordedAt: doc.recordedAt.toISOString(),
    uploadedAt: doc.uploadedAt.toISOString(),
  };
}

export class LocationPointRepository {
  async upsertPoint(
    input: CreateLocationPointInput,
  ): Promise<{ point: LocationPointRecord; created: boolean }> {
    const existing = await LocationPointModel.findOne({
      deviceId: input.deviceId,
      recordedAt: input.recordedAt,
    }).lean();

    if (existing) {
      return {
        point: toLocationPointRecord(existing),
        created: false,
      };
    }

    try {
      const created = await LocationPointModel.create({
        deviceId: input.deviceId,
        latitude: input.latitude,
        longitude: input.longitude,
        accuracyMeters: input.accuracyMeters,
        recordedAt: input.recordedAt,
        uploadedAt: input.uploadedAt,
        expiresAt: input.expiresAt,
      });

      return {
        point: toLocationPointRecord(created),
        created: true,
      };
    } catch (err) {
      if (!isMongoDuplicateKeyError(err)) {
        throw err;
      }

      const duplicate = await LocationPointModel.findOne({
        deviceId: input.deviceId,
        recordedAt: input.recordedAt,
      }).lean();

      if (!duplicate) {
        throw err;
      }

      return {
        point: toLocationPointRecord(duplicate),
        created: false,
      };
    }
  }

  async listByDevice(
    deviceId: string,
    options: ListLocationPointsOptions,
  ): Promise<LocationPointRecord[]> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return [];
    }

    const filter: Record<string, unknown> = {
      deviceId,
      expiresAt: { $gt: options.now },
    };

    if (options.from !== undefined || options.to !== undefined) {
      const recordedAtFilter: Record<string, Date> = {};
      if (options.from !== undefined) recordedAtFilter['$gte'] = options.from;
      if (options.to !== undefined) recordedAtFilter['$lte'] = options.to;
      filter['recordedAt'] = recordedAtFilter;
    }

    const docs = await LocationPointModel.find(filter)
      .sort({ recordedAt: -1 })
      .limit(options.limit)
      .lean();

    // Chronologically ascending so latest point sits at the end for dashboard views & paths.
    return docs.reverse().map(toLocationPointRecord);
  }

  async deleteByDevice(deviceId: string): Promise<number> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return 0;
    }

    const res = await LocationPointModel.deleteMany({ deviceId });
    return res.deletedCount ?? 0;
  }

  async listAllForExport(deviceId: string, now: Date): Promise<LocationPointRecord[]> {
    if (!mongoose.isValidObjectId(deviceId)) {
      return [];
    }

    const docs = await LocationPointModel.find({
      deviceId,
      expiresAt: { $gt: now },
    })
      .sort({ recordedAt: 1 })
      .lean();
    return docs.map(toLocationPointRecord);
  }

  async deleteByDeviceIds(deviceIds: readonly string[]): Promise<number> {
    const validIds = deviceIds.filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return 0;
    }

    const res = await LocationPointModel.deleteMany({ deviceId: { $in: validIds } });
    return res.deletedCount ?? 0;
  }

  async deleteExpired(now: Date): Promise<number> {
    const res = await LocationPointModel.deleteMany({ expiresAt: { $lte: now } });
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
    const deleted = await LocationPointModel.deleteMany({
      deviceId,
      recordedAt: { $lte: cutoff },
    });

    const remaining = await LocationPointModel.find({ deviceId }).select('_id recordedAt').lean();
    if (remaining.length > 0) {
      await LocationPointModel.bulkWrite(
        remaining.map((doc) => ({
          updateOne: {
            filter: { _id: doc._id },
            update: {
              $set: {
                expiresAt: new Date(doc.recordedAt.getTime() + retentionDays * MS_PER_DAY),
              },
            },
          },
        })),
      );
    }

    return deleted.deletedCount ?? 0;
  }
}
