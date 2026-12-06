import { Schema, model, type InferSchemaType } from 'mongoose';
import { CONSENT_EVENT_TYPES, SHARE_SCOPES } from '@togethertrack/shared-types';

const consentEventSchema = new Schema(
  {
    deviceId: {
      type: Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
    },
    shareId: {
      type: Schema.Types.ObjectId,
      ref: 'DeviceShare',
      default: null,
    },
    actorUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    targetViewerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    eventType: {
      type: String,
      enum: CONSENT_EVENT_TYPES,
      required: true,
    },
    scopes: {
      type: [String],
      enum: SHARE_SCOPES,
      required: true,
      default: [],
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'consent_events',
  },
);

consentEventSchema.index({ deviceId: 1, createdAt: -1 });

export type ConsentEventDocument = InferSchemaType<typeof consentEventSchema>;
export const ConsentEventModel = model('ConsentEvent', consentEventSchema);
