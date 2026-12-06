import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { ApiClientError } from '@/lib/apiClient';
import { apiErrorToResponse, noStoreJson } from '@/lib/bffResponse';
import {
  ACCESS_COOKIE_NAME,
  clearSessionCookies,
  createServerApiClient,
  REFRESH_COOKIE_NAME,
  writeSessionCookies,
} from '@/lib/session';

const ALLOWED_TOP_SEGMENTS = new Set(['devices', 'pairing', 'auth', 'account']);

export function isAllowedBffSegments(segments: readonly string[]): boolean {
  if (segments.length === 0) {
    return false;
  }
  if (segments.some((seg) => seg === '..' || seg === '.' || seg.includes('\\'))) {
    return false;
  }
  const top = segments[0];
  if (!top || !ALLOWED_TOP_SEGMENTS.has(top)) {
    return false;
  }
  if (top === 'auth' && segments[1] !== 'me') {
    return false;
  }
  if (top === 'pairing' && segments[1] !== 'accept') {
    return false;
  }
  if (top === 'account' && (segments.length !== 2 || segments[1] !== 'export')) {
    return false;
  }
  return true;
}

async function handleProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  if (!isAllowedBffSegments(path)) {
    return noStoreJson(
      { error: { code: 'FORBIDDEN', message: 'Requested API route is not allowed.' } },
      403,
    );
  }

  const method = request.method as 'GET' | 'POST' | 'PATCH' | 'DELETE';
  const cookieStore = await cookies();
  let accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;

  if (!accessToken && !refreshToken) {
    return noStoreJson(
      { error: { code: 'UNAUTHORIZED', message: 'Session expired. Please sign in again.' } },
      401,
    );
  }

  let parsedBody: unknown;
  if (method !== 'GET' && method !== 'DELETE') {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        return noStoreJson(
          { error: { code: 'VALIDATION_ERROR', message: 'Malformed JSON body.' } },
          400,
        );
      }
    }
  }

  const apiClient = createServerApiClient();
  const targetPath = `/${path.map((segment) => encodeURIComponent(segment)).join('/')}${request.nextUrl.search}`;

  const invoke = (token: string) =>
    apiClient.request<unknown>(targetPath, {
      method,
      accessToken: token,
      ...(parsedBody !== undefined ? { body: parsedBody } : {}),
    });

  try {
    if (!accessToken && refreshToken) {
      const refreshed = await apiClient.refresh({ refreshToken });
      writeSessionCookies(cookieStore, refreshed.tokens);
      accessToken = refreshed.tokens.accessToken;
    }

    const data = await invoke(accessToken as string);
    return noStoreJson({ data }, 200);
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401 && refreshToken) {
      try {
        const refreshed = await apiClient.refresh({ refreshToken });
        writeSessionCookies(cookieStore, refreshed.tokens);
        const retried = await invoke(refreshed.tokens.accessToken);
        return noStoreJson({ data: retried }, 200);
      } catch (refreshErr) {
        clearSessionCookies(cookieStore);
        return apiErrorToResponse(refreshErr);
      }
    }

    if (err instanceof ApiClientError && err.status === 401) {
      clearSessionCookies(cookieStore);
    }

    return apiErrorToResponse(err);
  }
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
