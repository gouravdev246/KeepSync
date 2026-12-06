import type { UserRole } from './domain.js';

export interface PublicUser {
  id: string;
  email: string;
  roles: readonly UserRole[];
  createdAt: string;
}

export interface AuthTokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
}

export interface AuthSessionResponse {
  user: PublicUser;
  tokens: AuthTokenPair;
}

export interface LogoutResponse {
  loggedOut: boolean;
}

export interface RegisterRequest {
  email: string;
  password: string;
  roles?: readonly UserRole[];
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface LogoutRequest {
  refreshToken: string;
}
