import { Schema, model, type InferSchemaType } from 'mongoose';
import { DEVICE_PLATFORMS, SHARE_SCOPES } from '@togethertrack/shared-types';

const deviceSchema = new Schema(
  {
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    platform: {
      type: String,
      enum: DEVICE_PLATFORMS,
      required: true,
    },
    deviceLabel: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    appVersion: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    sharingPaused: {
      type: Boolean,
      required: true,
      default: false,
    },
    enabledScopes: {
      type: [String],
      enum: SHARE_SCOPES,
      required: true,
      default: [],
    },
    usageRetentionDays: {
      type: Number,
      min: 1,
      max: 365,
      default: null,
    },
    locationRetentionDays: {
      type: Number,
      min: 1,
      max: 90,
      default: null,
    },
    batteryLevel: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    batteryCharging: {
      type: Boolean,
      default: null,
    },
    batteryUpdatedAt: {
      type: Date,
      default: null,
    },
    lastSeenAt: {
      type: Date,
      default: null,
    },
    unlinkedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'devices',
  },
);

deviceSchema.index({ ownerUserId: 1, unlinkedAt: 1 });
deviceSchema.index({ unlinkedAt: 1 });

export type DeviceDocument = InferSchemaType<typeof deviceSchema>;
export const DeviceModel = model('Device', deviceSchema);
