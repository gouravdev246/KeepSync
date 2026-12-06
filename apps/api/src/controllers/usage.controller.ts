import type { Request, Response } from 'express';
import type { UpsertUsageDailyRequest, UsageDailyQueryParams } from '@togethertrack/shared-types';
import { getAuthUser, getRouteParam, getValidatedQuery } from '../lib/requestContext.js';
import { sendSuccess } from '../lib/response.js';
import type { UsageService } from '../services/usage.service.js';

export class UsageController {
  private readonly usageService: UsageService;

  constructor(usageService: UsageService) {
    this.usageService = usageService;
  }

  upsertDaily = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const result = await this.usageService.upsertDailyUsage(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
      req.body as UpsertUsageDailyRequest,
    );
    sendSuccess(res, 200, result);
  };

  listDaily = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const query = getValidatedQuery<UsageDailyQueryParams>(res) ?? {};
    const result = await this.usageService.listDailyUsage(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
      query,
    );
    sendSuccess(res, 200, result);
  };
}
