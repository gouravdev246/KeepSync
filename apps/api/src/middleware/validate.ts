import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ValidationError } from '../lib/errors.js';
import { setValidatedQuery } from '../lib/requestContext.js';

function createValidationError(zodError: z.ZodError, message: string): ValidationError {
  const flattened = z.flattenError(zodError);
  return new ValidationError(message, {
    formErrors: flattened.formErrors,
    fieldErrors: flattened.fieldErrors,
  });
}

export function validateBody<T extends z.ZodType>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(createValidationError(parsed.error, 'Invalid request payload.'));
      return;
    }

    req.body = parsed.data;
    next();
  };
}

export function validateParams<T extends z.ZodType>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      next(createValidationError(parsed.error, 'Invalid URL parameters.'));
      return;
    }

    req.params = parsed.data as Record<string, string>;
    next();
  };
}

export function validateQuery<T extends z.ZodType>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      next(createValidationError(parsed.error, 'Invalid query parameters.'));
      return;
    }

    setValidatedQuery(res, parsed.data);
    next();
  };
}
