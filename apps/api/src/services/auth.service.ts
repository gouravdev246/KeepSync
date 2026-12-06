import { randomUUID } from 'node:crypto';
import {
  USER_ROLES,
  type AuthSessionResponse,
  type LoginRequest,
  type LogoutRequest,
  type LogoutResponse,
  type PublicUser,
  type RefreshTokenRequest,
  type RegisterRequest,
} from '@togethertrack/shared-types';
import { UnauthorizedError } from '../lib/errors.js';
import type { RefreshTokenRepository } from '../repositories/refreshToken.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import type { PasswordService } from './password.service.js';
import type { TokenService } from './token.service.js';

export interface AuthServiceDependencies {
  userRepository: UserRepository;
  refreshTokenRepository: RefreshTokenRepository;
  passwordService: PasswordService;
  tokenService: TokenService;
  refreshTtlSeconds: number;
}

export class AuthService {
  private readonly userRepository: UserRepository;
  private readonly refreshTokenRepository: RefreshTokenRepository;
  private readonly passwordService: PasswordService;
  private readonly tokenService: TokenService;
  private readonly refreshTtlSeconds: number;

  constructor(deps: AuthServiceDependencies) {
    this.userRepository = deps.userRepository;
    this.refreshTokenRepository = deps.refreshTokenRepository;
    this.passwordService = deps.passwordService;
    this.tokenService = deps.tokenService;
    this.refreshTtlSeconds = deps.refreshTtlSeconds;
  }

  async register(input: RegisterRequest): Promise<AuthSessionResponse> {
    const passwordHash = await this.passwordService.hash(input.password);
    const roles = input.roles && input.roles.length > 0 ? input.roles : [...USER_ROLES];

    const user = await this.userRepository.createUser({
      email: input.email,
      passwordHash,
      roles,
    });

    const familyId = randomUUID();
    return this.issueSessionTokens(user, familyId);
  }

  async login(input: LoginRequest): Promise<AuthSessionResponse> {
    const authRecord = await this.userRepository.findByEmailWithPassword(input.email);
    if (!authRecord || authRecord.deletedAt !== null) {
      await this.passwordService.verifyDummy(input.password);
      throw new UnauthorizedError('Invalid email or password.');
    }

    const passwordMatches = await this.passwordService.verify(
      authRecord.passwordHash,
      input.password,
    );
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const familyId = randomUUID();
    return this.issueSessionTokens(authRecord.user, familyId);
  }

  async refresh(input: RefreshTokenRequest): Promise<AuthSessionResponse> {
    const now = new Date();
    const tokenHash = this.tokenService.hashRefreshToken(input.refreshToken);
    const existingToken = await this.refreshTokenRepository.findByTokenHash(tokenHash);

    if (!existingToken) {
      throw new UnauthorizedError('Invalid or expired refresh token.');
    }

    // Reuse detection: any replay of an already-rotated/revoked token revokes its entire family.
    if (existingToken.revokedAt !== null) {
      await this.refreshTokenRepository.revokeFamily(existingToken.familyId, now);
      throw new UnauthorizedError('Refresh token has already been revoked.');
    }

    if (existingToken.expiresAt <= now) {
      throw new UnauthorizedError('Refresh token has expired.');
    }

    const activeUser = await this.userRepository.findActiveById(existingToken.userId);
    if (!activeUser) {
      await this.refreshTokenRepository.revokeFamily(existingToken.familyId, now);
      throw new UnauthorizedError('User account is not active.');
    }

    const nextRawRefreshToken = this.tokenService.generateOpaqueRefreshToken();
    const nextTokenHash = this.tokenService.hashRefreshToken(nextRawRefreshToken);

    const rotated = await this.refreshTokenRepository.markRotatedAtomically(
      tokenHash,
      nextTokenHash,
      now,
    );
    if (!rotated) {
      await this.refreshTokenRepository.revokeFamily(existingToken.familyId, now);
      throw new UnauthorizedError('Refresh token has already been used.');
    }

    const expiresAt = new Date(now.getTime() + this.refreshTtlSeconds * 1000);
    return this.storeAndSignSession(
      activeUser,
      existingToken.familyId,
      nextRawRefreshToken,
      nextTokenHash,
      expiresAt,
    );
  }

  async logout(input: LogoutRequest): Promise<LogoutResponse> {
    const tokenHash = this.tokenService.hashRefreshToken(input.refreshToken);
    const existingToken = await this.refreshTokenRepository.findByTokenHash(tokenHash);

    if (existingToken) {
      await this.refreshTokenRepository.revokeFamily(existingToken.familyId, new Date());
    }

    return { loggedOut: true };
  }

  async getCurrentUser(userId: string): Promise<PublicUser> {
    const user = await this.userRepository.findActiveById(userId);
    if (!user) {
      throw new UnauthorizedError('User account is not active.');
    }
    return user;
  }

  private async issueSessionTokens(
    user: PublicUser,
    familyId: string,
  ): Promise<AuthSessionResponse> {
    const now = new Date();
    const rawRefreshToken = this.tokenService.generateOpaqueRefreshToken();
    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const expiresAt = new Date(now.getTime() + this.refreshTtlSeconds * 1000);

    return this.storeAndSignSession(user, familyId, rawRefreshToken, tokenHash, expiresAt);
  }

  private async storeAndSignSession(
    user: PublicUser,
    familyId: string,
    rawRefreshToken: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthSessionResponse> {
    await this.refreshTokenRepository.createToken({
      userId: user.id,
      familyId,
      tokenHash,
      expiresAt,
    });

    const signedAccess = this.tokenService.signAccessToken(user.id, user.roles);

    return {
      user,
      tokens: {
        accessToken: signedAccess.accessToken,
        refreshToken: rawRefreshToken,
        tokenType: 'Bearer',
        expiresInSeconds: signedAccess.expiresInSeconds,
      },
    };
  }
}
