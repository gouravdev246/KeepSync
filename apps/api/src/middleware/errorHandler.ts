import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { AppError, isMongoDuplicateKeyError } from '../lib/errors.js';
import { getRequestId } from '../lib/requestContext.js';
import { sendError } from '../lib/response.js';

function isJsonSyntaxError(err: unknown): boolean {
  return err instanceof SyntaxError && 'status' in err && 'body' in err;
}

export function notFoundHandler(_req: Request, res: Response): void {
  sendError(res, 404, {
    code: 'NOT_FOUND',
    message: 'The requested endpoint does not exist.',
  });
}

export function createErrorHandler(logger: Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = getRequestId(res);

    if (res.headersSent) {
      return;
    }

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error(
          { requestId, method: req.method, path: req.path, code: err.code },
          err.message,
        );
      } else {
        logger.warn({ requestId, method: req.method, path: req.path, code: err.code }, err.message);
      }

      sendError(res, err.statusCode, {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
      return;
    }

    if (isJsonSyntaxError(err)) {
      logger.warn({ requestId, method: req.method, path: req.path }, 'malformed_json_body');
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Malformed JSON request body.',
      });
      return;
    }

    if (isMongoDuplicateKeyError(err)) {
      logger.warn({ requestId, method: req.method, path: req.path }, 'duplicate_key_conflict');
      sendError(res, 409, {
        code: 'CONFLICT',
        message: 'A record with this identifier already exists.',
      });
      return;
    }

    logger.error(
      {
        requestId,
        method: req.method,
        path: req.path,
        errorName: err instanceof Error ? err.name : 'UnknownError',
      },
      'unhandled_internal_error',
    );

    sendError(res, 500, {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred.',
    });
  };
}
