import { Router, type RequestHandler } from 'express';
import {
  loginRequestSchema,
  logoutRequestSchema,
  refreshRequestSchema,
  registerRequestSchema,
} from '@togethertrack/shared-validation';
import type { AuthController } from '../controllers/auth.controller.js';
import { validateBody } from '../middleware/validate.js';

export interface AuthRouterMiddleware {
  authenticate: RequestHandler;
  authRateLimiter: RequestHandler;
}

export function createAuthRouter(
  controller: AuthController,
  middleware: AuthRouterMiddleware,
): Router {
  const router = Router();

  router.post(
    '/register',
    middleware.authRateLimiter,
    validateBody(registerRequestSchema),
    controller.register,
  );
  router.post(
    '/login',
    middleware.authRateLimiter,
    validateBody(loginRequestSchema),
    controller.login,
  );
  router.post(
    '/refresh',
    middleware.authRateLimiter,
    validateBody(refreshRequestSchema),
    controller.refresh,
  );
  router.post('/logout', validateBody(logoutRequestSchema), controller.logout);
  router.get('/me', middleware.authenticate, controller.me);

  return router;
}
