import type { Request, Response } from 'express';
import type { AcceptPairingRequest, UpdateDeviceShareRequest } from '@togethertrack/shared-types';
import { getAuthUser, getRouteParam } from '../lib/requestContext.js';
import { sendSuccess } from '../lib/response.js';
import type { PairingService } from '../services/pairing.service.js';

export class PairingController {
  private readonly pairingService: PairingService;

  constructor(pairingService: PairingService) {
    this.pairingService = pairingService;
  }

  createCode = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const code = await this.pairingService.createPairingCode(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 201, code);
  };

  acceptCode = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const accepted = await this.pairingService.acceptPairingCode(
      authUser,
      req.body as AcceptPairingRequest,
    );
    sendSuccess(res, 200, accepted);
  };

  listShares = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const shares = await this.pairingService.listDeviceShares(
      getRouteParam(req, 'deviceId'),
      authUser.userId,
    );
    sendSuccess(res, 200, { shares });
  };

  updateShare = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const share = await this.pairingService.updateDeviceShare(
      getRouteParam(req, 'deviceId'),
      getRouteParam(req, 'shareId'),
      authUser.userId,
      req.body as UpdateDeviceShareRequest,
    );
    sendSuccess(res, 200, { share });
  };

  revokeShare = async (req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const share = await this.pairingService.revokeOrUnlinkShare(
      getRouteParam(req, 'deviceId'),
      getRouteParam(req, 'shareId'),
      authUser.userId,
    );
    sendSuccess(res, 200, { share });
  };
}
