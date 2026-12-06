import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../lib/errors.js';
import { setAuthUser } from '../lib/requestContext.js';
import type { UserRepository } from '../repositories/user.repository.js';
import type { TokenService } from '../services/token.service.js';

export function createAuthenticateMiddleware(
  tokenService: TokenService,
  userRepository: UserRepository,
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.header('authorization');
    if (!authHeader) {
      next(new UnauthorizedError('Missing Authorization header.'));
      return;
    }

    const [scheme, token] = authHeader.split(' ');
    if (scheme !== 'Bearer' || !token) {
      next(new UnauthorizedError('Invalid Authorization header format.'));
      return;
    }

    const verified = tokenService.verifyAccessToken(token);
    const activeUser = await userRepository.findActiveById(verified.userId);
    if (!activeUser) {
      next(new UnauthorizedError('User account is not active.'));
      return;
    }

    setAuthUser(res, {
      userId: activeUser.id,
      roles: activeUser.roles,
      tokenId: verified.tokenId,
    });
    res.setHeader('Cache-Control', 'no-store');
    next();
  };
}
