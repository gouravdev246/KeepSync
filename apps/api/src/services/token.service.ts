import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { USER_ROLES, type UserRole } from '@togethertrack/shared-types';
import { UnauthorizedError } from '../lib/errors.js';

const JWT_ISSUER = 'togethertrack-api';
const JWT_AUDIENCE = 'togethertrack-clients';

const accessTokenPayloadSchema = z.object({
  sub: z.string().min(1),
  jti: z.string().min(1),
  roles: z.array(z.enum(USER_ROLES)).min(1),
  tokenType: z.literal('access'),
});

export interface TokenServiceConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
}

export interface SignedAccessToken {
  accessToken: string;
  tokenId: string;
  expiresInSeconds: number;
}

export interface VerifiedAccessToken {
  userId: string;
  roles: readonly UserRole[];
  tokenId: string;
}

export class TokenService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtlSeconds: number;

  constructor(config: TokenServiceConfig) {
    this.accessSecret = config.accessSecret;
    this.refreshSecret = config.refreshSecret;
    this.accessTtlSeconds = config.accessTtlSeconds;
  }

  signAccessToken(userId: string, roles: readonly UserRole[]): SignedAccessToken {
    const tokenId = randomUUID();
    const accessToken = jwt.sign(
      {
        roles: [...roles],
        tokenType: 'access',
      },
      this.accessSecret,
      {
        algorithm: 'HS256',
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        subject: userId,
        jwtid: tokenId,
        expiresIn: this.accessTtlSeconds,
      },
    );

    return {
      accessToken,
      tokenId,
      expiresInSeconds: this.accessTtlSeconds,
    };
  }

  verifyAccessToken(token: string): VerifiedAccessToken {
    let rawPayload: unknown;
    try {
      rawPayload = jwt.verify(token, this.accessSecret, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedError('Invalid or expired access token.');
    }

    const parsed = accessTokenPayloadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      throw new UnauthorizedError('Invalid access token claims.');
    }

    return {
      userId: parsed.data.sub,
      roles: parsed.data.roles,
      tokenId: parsed.data.jti,
    };
  }

  generateOpaqueRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  hashRefreshToken(rawToken: string): string {
    return createHmac('sha256', this.refreshSecret).update(rawToken).digest('hex');
  }
}
