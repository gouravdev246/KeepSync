import { Router, type RequestHandler } from 'express';
import { deleteAccountRequestSchema } from '@togethertrack/shared-validation';
import type { PrivacyController } from '../controllers/privacy.controller.js';
import { validateBody } from '../middleware/validate.js';

export interface AccountRouterMiddleware {
  authenticate: RequestHandler;
  sensitiveRateLimiter: RequestHandler;
}

export function createAccountRouter(
  controller: PrivacyController,
  middleware: AccountRouterMiddleware,
): Router {
  const router = Router();
  router.use(middleware.authenticate);

  router.get('/export', middleware.sensitiveRateLimiter, controller.exportAccountData);
  router.delete(
    '/',
    middleware.sensitiveRateLimiter,
    validateBody(deleteAccountRequestSchema),
    controller.deleteAccount,
  );

  return router;
}
