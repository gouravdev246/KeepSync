import type { Request, Response } from 'express';
import type {
  CreateLocationPointRequest,
  LocationHistoryQueryParams,
} from '@togethertrack/shared-types';
import { getAuthUser, getRouteParam, getValidatedQuery } from '../lib/requestContext.js';
import { sendSuccess } from '../lib/response.js';
import type { LocationService } from '../services/location.service.js';

export class LocationController {
  private readonly locationService: LocationService;

  constructor(locationService: LocationService) {
    this.locationService = locationService;
  }

  record = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const result = await this.locationService.recordLocationPoint(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
      req.body as CreateLocationPointRequest,
    );
    sendSuccess(res, result.created ? 201 : 200, result);
  };

  listHistory = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const query = getValidatedQuery<LocationHistoryQueryParams>(res) ?? {};
    const result = await this.locationService.listLocationHistory(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
      query,
    );
    sendSuccess(res, 200, result);
  };

  deleteHistory = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const result = await this.locationService.deleteLocationHistory(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, result);
  };
}
