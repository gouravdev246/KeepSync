import { Schema, model, type InferSchemaType } from 'mongoose';

const pairingCodeSchema = new Schema(
  {
    deviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
    },
    createdByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    codeHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    usedByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'pairing_codes',
  },
);

pairingCodeSchema.index({ codeHash: 1 }, { unique: true });
pairingCodeSchema.index({ deviceId: 1, usedAt: 1 });
pairingCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type PairingCodeDocument = InferSchemaType<typeof pairingCodeSchema>;
export const PairingCodeModel = model('PairingCode', pairingCodeSchema);
