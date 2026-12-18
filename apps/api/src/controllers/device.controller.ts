import type { Request, Response } from 'express';
import type {
  RegisterDeviceRequest,
  UpdateDeviceBatteryRequest,
  UpdateDeviceRequest,
} from '@togethertrack/shared-types';
import { getAuthUser, getRouteParam } from '../lib/requestContext.js';
import { sendSuccess } from '../lib/response.js';
import type { DeviceService } from '../services/device.service.js';

export class DeviceController {
  private readonly deviceService: DeviceService;

  constructor(deviceService: DeviceService) {
    this.deviceService = deviceService;
  }

  register = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const device = await this.deviceService.registerDevice(
      authUser,
      req.body as RegisterDeviceRequest,
    );
    sendSuccess(res, 201, { device });
  };

  list = async (_req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const devices = await this.deviceService.listAccessibleDevices(authUser.userId);
    sendSuccess(res, 200, { devices });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const device = await this.deviceService.getDeviceDetails(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, { device });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const device = await this.deviceService.updateDevice(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
      req.body as UpdateDeviceRequest,
    );
    sendSuccess(res, 200, { device });
  };

  updateBattery = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const device = await this.deviceService.updateDeviceBattery(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
      req.body as UpdateDeviceBatteryRequest,
    );
    sendSuccess(res, 200, { device });
  };

  unlink = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const device = await this.deviceService.unlinkDevice(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, { device });
  };

  listConsentEvents = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const events = await this.deviceService.listConsentEvents(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, { events });
  };
}
