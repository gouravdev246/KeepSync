import cors from 'cors';
import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { AppConfig } from '../config/env.js';
import { ForbiddenError } from '../lib/errors.js';
import { sendError } from '../lib/response.js';

export function createHelmetMiddleware(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: {
      maxAge: 31_536_000,
      includeSubDomains: true,
    },
  });
}

export function createCorsMiddleware(allowedOrigins: readonly string[]): RequestHandler {
  const originSet = new Set(allowedOrigins);

  return cors({
    origin(origin, callback) {
      // Allow requests without an Origin header (native mobile apps, server-to-server, CLI).
      if (!origin) {
        callback(null, true);
        return;
      }

      if (originSet.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new ForbiddenError('Origin is not allowed by CORS policy.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
}

export interface RateLimiters {
  general: RequestHandler;
  auth: RequestHandler;
}

export function createRateLimiters(config: AppConfig): RateLimiters {
  const createLimiter = (limit: number, message: string): RequestHandler =>
    rateLimit({
      windowMs: config.rateLimitWindowMs,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) => {
        sendError(res, 429, {
          code: 'RATE_LIMITED',
          message,
        });
      },
    });

  return {
    general: createLimiter(
      config.rateLimitMaxRequests,
      'Too many requests. Please slow down and try again.',
    ),
    auth: createLimiter(
      config.authRateLimitMaxRequests,
      'Too many authentication attempts. Please wait before trying again.',
    ),
  };
}
