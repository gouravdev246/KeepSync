import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { AuthTokenPair, PublicUser } from '@togethertrack/shared-types';
import { ApiClientError, TogetherTrackApiClient } from './apiClient';
import { getApiBaseUrl } from './env';

export const ACCESS_COOKIE_NAME = 'tt_access';
export const REFRESH_COOKIE_NAME = 'tt_refresh';

export interface CookieWriter {
  set: (
    name: string,
    value: string,
    options: {
      httpOnly: boolean;
      sameSite: 'lax';
      secure: boolean;
      path: string;
      maxAge: number;
    },
  ) => void;
  delete: (name: string) => void;
}

export function writeSessionCookies(cookieStore: CookieWriter, tokens: AuthTokenPair): void {
  const isProduction = process.env['NODE_ENV'] === 'production';

  cookieStore.set(ACCESS_COOKIE_NAME, tokens.accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: tokens.expiresInSeconds,
  });

  cookieStore.set(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearSessionCookies(cookieStore: CookieWriter): void {
  cookieStore.delete(ACCESS_COOKIE_NAME);
  cookieStore.delete(REFRESH_COOKIE_NAME);
}

export function createServerApiClient(): TogetherTrackApiClient {
  return new TogetherTrackApiClient({ baseUrl: getApiBaseUrl() });
}

export interface ServerSessionContext {
  user: PublicUser;
  accessToken: string;
  apiClient: TogetherTrackApiClient;
}

/**
 * Resolves the authenticated session for Server Components without caching.
 * Redirects to /api/session/refresh if only a refresh token is available,
 * or directly to /login if unauthenticated/revoked.
 */
export async function requireServerSession(
  currentPath = '/devices',
): Promise<ServerSessionContext> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;

  if (!accessToken && !refreshToken) {
    redirect(`/login?next=${encodeURIComponent(currentPath)}`);
  }

  if (!accessToken && refreshToken) {
    redirect(`/api/session/refresh?next=${encodeURIComponent(currentPath)}`);
  }

  const apiClient = createServerApiClient();
  try {
    const user = await apiClient.getMe(accessToken as string);
    return {
      user,
      accessToken: accessToken as string,
      apiClient,
    };
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401) {
      // Delegate to /api/session/refresh so stale cookies are rotated or cleared before /login.
      redirect(`/api/session/refresh?next=${encodeURIComponent(currentPath)}`);
    }
    throw err;
  }
}
