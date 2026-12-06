import type { Request, Response } from 'express';
import type { UserRole } from '@togethertrack/shared-types';
import { UnauthorizedError } from './errors.js';

export interface AuthenticatedUser {
  userId: string;
  roles: readonly UserRole[];
  tokenId: string;
}

export function getRouteParam(req: Request, key: string): string {
  const value = req.params[key];
  return typeof value === 'string' ? value : '';
}

export function setRequestId(res: Response, requestId: string): void {
  res.locals['requestId'] = requestId;
}

export function getRequestId(res: Response): string {
  const value = res.locals['requestId'];
  return typeof value === 'string' && value.length > 0 ? value : 'unknown';
}

export function setAuthUser(res: Response, authUser: AuthenticatedUser): void {
  res.locals['authUser'] = authUser;
}

export function getAuthUser(res: Response): AuthenticatedUser {
  const value = res.locals['authUser'] as AuthenticatedUser | undefined;
  if (!value) {
    throw new UnauthorizedError('Authentication is required.');
  }
  return value;
}

export function setValidatedQuery(res: Response, query: unknown): void {
  res.locals['validatedQuery'] = query;
}

export function getValidatedQuery<T>(res: Response): T {
  return res.locals['validatedQuery'] as T;
}
