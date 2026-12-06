import type { Response } from 'express';
import type { ApiError, ApiErrorResponse, ApiSuccessResponse } from '@togethertrack/shared-types';
import { getRequestId } from './requestContext.js';

export function sendSuccess<T>(res: Response, statusCode: number, data: T): void {
  const payload: ApiSuccessResponse<T> = {
    data,
    error: null,
    requestId: getRequestId(res),
  };
  res.status(statusCode).json(payload);
}

export function sendError(res: Response, statusCode: number, error: ApiError): void {
  const payload: ApiErrorResponse = {
    data: null,
    error,
    requestId: getRequestId(res),
  };
  res.status(statusCode).json(payload);
}
