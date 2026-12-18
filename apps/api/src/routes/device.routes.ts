import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  createLocationPointRequestSchema,
  locationHistoryQuerySchema,
  objectIdSchema,
  registerDeviceRequestSchema,
  updateDeviceBatteryRequestSchema,
  updateDeviceRequestSchema,
  updateDeviceShareRequestSchema,
  upsertUsageDailyRequestSchema,
  usageDailyQuerySchema,
} from '@togethertrack/shared-validation';
import type { DeviceController } from '../controllers/device.controller.js';
import type { LocationController } from '../controllers/location.controller.js';
import type { PairingController } from '../controllers/pairing.controller.js';
import type { PrivacyController } from '../controllers/privacy.controller.js';
import type { UsageController } from '../controllers/usage.controller.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';

const deviceIdParamsSchema = z.object({
  deviceId: objectIdSchema,
});

const deviceShareParamsSchema = z.object({
  deviceId: objectIdSchema,
  shareId: objectIdSchema,
});

export interface DeviceRouterMiddleware {
  authenticate: RequestHandler;
  pairingRateLimiter: RequestHandler;
}

export function createDeviceRouter(
  deviceController: DeviceController,
  pairingController: PairingController,
  usageController: UsageController,
  locationController: LocationController,
  privacyController: PrivacyController,
  middleware: DeviceRouterMiddleware,
): Router {
  const router = Router();
  router.use(middleware.authenticate);

  router.post('/', validateBody(registerDeviceRequestSchema), deviceController.register);
  router.get('/', deviceController.list);

  router.get('/:deviceId', validateParams(deviceIdParamsSchema), deviceController.getById);
  router.patch(
    '/:deviceId',
    validateParams(deviceIdParamsSchema),
    validateBody(updateDeviceRequestSchema),
    deviceController.update,
  );
  router.post(
    '/:deviceId/battery',
    validateParams(deviceIdParamsSchema),
    validateBody(updateDeviceBatteryRequestSchema),
    deviceController.updateBattery,
  );
  router.delete('/:deviceId', validateParams(deviceIdParamsSchema), deviceController.unlink);

  router.get(
    '/:deviceId/consent-events',
    validateParams(deviceIdParamsSchema),
    deviceController.listConsentEvents,
  );

  router.post(
    '/:deviceId/pairing-codes',
    middleware.pairingRateLimiter,
    validateParams(deviceIdParamsSchema),
    pairingController.createCode,
  );
  router.get(
    '/:deviceId/shares',
    validateParams(deviceIdParamsSchema),
    pairingController.listShares,
  );
  router.patch(
    '/:deviceId/shares/:shareId',
    validateParams(deviceShareParamsSchema),
    validateBody(updateDeviceShareRequestSchema),
    pairingController.updateShare,
  );
  router.delete(
    '/:deviceId/shares/:shareId',
    validateParams(deviceShareParamsSchema),
    pairingController.revokeShare,
  );

  router.post(
    '/:deviceId/usage-daily',
    validateParams(deviceIdParamsSchema),
    validateBody(upsertUsageDailyRequestSchema),
    usageController.upsertDaily,
  );
  router.get(
    '/:deviceId/usage-daily',
    validateParams(deviceIdParamsSchema),
    validateQuery(usageDailyQuerySchema),
    usageController.listDaily,
  );
  router.delete(
    '/:deviceId/usage-daily',
    validateParams(deviceIdParamsSchema),
    privacyController.deleteUsageHistory,
  );

  router.post(
    '/:deviceId/location',
    validateParams(deviceIdParamsSchema),
    validateBody(createLocationPointRequestSchema),
    locationController.record,
  );
  router.get(
    '/:deviceId/location-history',
    validateParams(deviceIdParamsSchema),
    validateQuery(locationHistoryQuerySchema),
    locationController.listHistory,
  );
  router.delete(
    '/:deviceId/location-history',
    validateParams(deviceIdParamsSchema),
    locationController.deleteHistory,
  );

  router.delete(
    '/:deviceId/data',
    validateParams(deviceIdParamsSchema),
    privacyController.deleteDeviceData,
  );
  router.get(
    '/:deviceId/export',
    middleware.pairingRateLimiter,
    validateParams(deviceIdParamsSchema),
    privacyController.exportDeviceData,
  );

  return router;
}
