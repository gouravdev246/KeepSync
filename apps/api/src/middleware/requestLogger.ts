import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { getRequestId } from '../lib/requestContext.js';

export function createRequestLoggerMiddleware(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startNs = process.hrtime.bigint();

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      logger.info(
        {
          requestId: getRequestId(res),
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Math.round(durationMs * 100) / 100,
        },
        'http_request_completed',
      );
    });

    next();
  };
}
