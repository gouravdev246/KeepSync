import type { ApiErrorCode } from '@togethertrack/shared-types';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;
  public readonly isOperational = true;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Request validation failed.', details?: Record<string, unknown>) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to access this resource.') {
    super(403, 'FORBIDDEN', message);
  }
}

export class PermissionScopeRequiredError extends AppError {
  constructor(message = 'This viewer is not authorized to access this data.') {
    super(403, 'PERMISSION_SCOPE_REQUIRED', message);
  }
}

export class PairingCodeInvalidError extends AppError {
  constructor(message = 'The pairing code is invalid.') {
    super(400, 'PAIRING_CODE_INVALID', message);
  }
}

export class PairingCodeExpiredError extends AppError {
  constructor(message = 'The pairing code has expired.') {
    super(410, 'PAIRING_CODE_EXPIRED', message);
  }
}

export class PairingCodeUsedError extends AppError {
  constructor(message = 'The pairing code has already been used.') {
    super(409, 'PAIRING_CODE_ALREADY_USED', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource was not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists.') {
    super(409, 'CONFLICT', message);
  }
}

export class RateLimitedError extends AppError {
  constructor(message = 'Too many requests. Please try again later.') {
    super(429, 'RATE_LIMITED', message);
  }
}

export function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}
