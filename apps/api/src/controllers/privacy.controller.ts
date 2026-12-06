import type { Request, Response } from 'express';
import type { DeleteAccountRequest } from '@togethertrack/shared-types';
import { getAuthUser, getRouteParam } from '../lib/requestContext.js';
import { sendSuccess } from '../lib/response.js';
import type { PrivacyService } from '../services/privacy.service.js';

export class PrivacyController {
  private readonly privacyService: PrivacyService;

  constructor(privacyService: PrivacyService) {
    this.privacyService = privacyService;
  }

  deleteUsageHistory = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const result = await this.privacyService.deleteUsageHistory(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, result);
  };

  deleteDeviceData = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const result = await this.privacyService.deleteDeviceData(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, result);
  };

  exportDeviceData = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const bundle = await this.privacyService.exportDeviceData(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, bundle);
  };

  exportAccountData = async (_req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const bundle = await this.privacyService.exportAccountData(authUser.userId);
    sendSuccess(res, 200, bundle);
  };

  deleteAccount = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const result = await this.privacyService.deleteAccount(
      authUser.userId,
      req.body as DeleteAccountRequest,
    );
    sendSuccess(res, 200, result);
  };
}
