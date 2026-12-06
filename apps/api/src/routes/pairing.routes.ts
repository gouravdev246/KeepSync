import { Router, type RequestHandler } from 'express';
import { acceptPairingRequestSchema } from '@togethertrack/shared-validation';
import type { PairingController } from '../controllers/pairing.controller.js';
import { validateBody } from '../middleware/validate.js';

export interface PairingRouterMiddleware {
  authenticate: RequestHandler;
  pairingRateLimiter: RequestHandler;
}

export function createPairingRouter(
  controller: PairingController,
  middleware: PairingRouterMiddleware,
): Router {
  const router = Router();
  router.use(middleware.authenticate);

  router.post(
    '/accept',
    middleware.pairingRateLimiter,
    validateBody(acceptPairingRequestSchema),
    controller.acceptCode,
  );

  return router;
}
