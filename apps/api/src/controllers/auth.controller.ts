import type { Request, Response } from 'express';
import type {
  LoginRequest,
  LogoutRequest,
  RefreshTokenRequest,
  RegisterRequest,
} from '@togethertrack/shared-types';
import { getAuthUser } from '../lib/requestContext.js';
import { sendSuccess } from '../lib/response.js';
import type { AuthService } from '../services/auth.service.js';

export class AuthController {
  private readonly authService: AuthService;

  constructor(authService: AuthService) {
    this.authService = authService;
  }

  register = async (req: Request, res: Response): Promise<void> => {
    const session = await this.authService.register(req.body as RegisterRequest);
    sendSuccess(res, 201, session);
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const session = await this.authService.login(req.body as LoginRequest);
    sendSuccess(res, 200, session);
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const session = await this.authService.refresh(req.body as RefreshTokenRequest);
    sendSuccess(res, 200, session);
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.logout(req.body as LogoutRequest);
    sendSuccess(res, 200, result);
  };

  me = async (_req: Request, res: Response): Promise<void> => {
    const authUser = getAuthUser(res);
    const user = await this.authService.getCurrentUser(authUser.userId);
    sendSuccess(res, 200, { user });
  };
}
