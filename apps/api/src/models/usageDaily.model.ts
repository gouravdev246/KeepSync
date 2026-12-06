import { Schema, model, type InferSchemaType } from 'mongoose';

const usageAppSubSchema = new Schema(
  {
    packageName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    foregroundMinutes: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const usageDailySchema = new Schema(
  {
    deviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
    },
    localDate: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10,
    },
    timezone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    totalForegroundMinutes: {
      type: Number,
      required: true,
      min: 0,
    },
    apps: {
      type: [usageAppSubSchema],
      required: true,
      default: [],
    },
    collectedAt: {
      type: Date,
      required: true,
    },
    uploadedAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: false,
    collection: 'usage_daily',
  },
);

usageDailySchema.index({ deviceId: 1, localDate: 1 }, { unique: true });
usageDailySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type UsageDailyDocument = InferSchemaType<typeof usageDailySchema>;
export const UsageDailyModel = model('UsageDaily', usageDailySchema);
