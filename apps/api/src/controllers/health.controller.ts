import type { Request, Response } from 'express';
import type { HealthStatus } from '@togethertrack/shared-types';
import { sendSuccess } from '../lib/response.js';

export const API_SERVICE_NAME = 'togethertrack-api';
export const API_SERVICE_VERSION = '0.0.1';

export type DatabaseHealthChecker = () => 'connected' | 'disconnected' | 'not_configured';

export function getServiceManifest(
  now: Date = new Date(),
  databaseStatus?: 'connected' | 'disconnected' | 'not_configured',
): HealthStatus {
  const isDegraded = databaseStatus === 'disconnected';
  return {
    status: isDegraded ? 'degraded' : 'ok',
    service: API_SERVICE_NAME,
    version: API_SERVICE_VERSION,
    timestamp: now.toISOString(),
    ...(databaseStatus !== undefined ? { checks: { database: databaseStatus } } : {}),
  };
}

export class HealthController {
  private readonly checkDatabase: DatabaseHealthChecker;

  constructor(checkDatabase: DatabaseHealthChecker) {
    this.checkDatabase = checkDatabase;
  }

  getHealth = (_req: Request, res: Response): void => {
    const dbStatus = this.checkDatabase();
    const manifest = getServiceManifest(new Date(), dbStatus);
    const httpStatus = manifest.status === 'ok' ? 200 : 503;
    sendSuccess(res, httpStatus, manifest);
  };
}
