import { Schema, model, type InferSchemaType } from 'mongoose';
import { DEVICE_SHARE_STATUSES, SHARE_SCOPES } from '@togethertrack/shared-types';

const deviceShareSchema = new Schema(
  {
    deviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
    },
    viewerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    scopes: {
      type: [String],
      enum: SHARE_SCOPES,
      required: true,
      default: [],
    },
    status: {
      type: String,
      enum: DEVICE_SHARE_STATUSES,
      required: true,
      default: 'pending',
    },
    requestedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    consentedAt: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'device_shares',
  },
);

deviceShareSchema.index({ deviceId: 1, viewerUserId: 1 }, { unique: true });
deviceShareSchema.index({ viewerUserId: 1, status: 1 });
deviceShareSchema.index({ deviceId: 1, status: 1 });

export type DeviceShareDocument = InferSchemaType<typeof deviceShareSchema>;
export const DeviceShareModel = model('DeviceShare', deviceShareSchema);
