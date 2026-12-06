import { Schema, model, type InferSchemaType } from 'mongoose';

const locationPointSchema = new Schema(
  {
    deviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
    },
    latitude: {
      type: Number,
      required: true,
      min: -90,
      max: 90,
    },
    longitude: {
      type: Number,
      required: true,
      min: -180,
      max: 180,
    },
    accuracyMeters: {
      type: Number,
      required: true,
      min: 0,
    },
    recordedAt: {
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
    collection: 'location_points',
  },
);

locationPointSchema.index({ deviceId: 1, recordedAt: 1 }, { unique: true });
locationPointSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type LocationPointDocument = InferSchemaType<typeof locationPointSchema>;
export const LocationPointModel = model('LocationPoint', locationPointSchema);
