import { cookies } from 'next/headers';
import { deleteAccountRequestSchema } from '@togethertrack/shared-validation';
import { ApiClientError } from '@/lib/apiClient';
import { apiErrorToResponse, noStoreJson } from '@/lib/bffResponse';
import {
  ACCESS_COOKIE_NAME,
  clearSessionCookies,
  createServerApiClient,
  REFRESH_COOKIE_NAME,
  writeSessionCookies,
} from '@/lib/session';

export async function DELETE(request: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return noStoreJson(
      { error: { code: 'VALIDATION_ERROR', message: 'Current account password is required.' } },
      400,
    );
  }

  const parsed = deleteAccountRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Current account password is required.',
        },
      },
      400,
    );
  }

  const cookieStore = await cookies();
  let accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;

  if (!accessToken && !refreshToken) {
    return noStoreJson(
      { error: { code: 'UNAUTHORIZED', message: 'Session expired. Please sign in again.' } },
      401,
    );
  }

  const apiClient = createServerApiClient();

  try {
    if (!accessToken && refreshToken) {
      const refreshed = await apiClient.refresh({ refreshToken });
      writeSessionCookies(cookieStore, refreshed.tokens);
      accessToken = refreshed.tokens.accessToken;
    }

    const result = await apiClient.deleteAccount(accessToken as string, parsed.data);
    clearSessionCookies(cookieStore);
    return noStoreJson({ data: result }, 200);
  } catch (err) {
    if (
      err instanceof ApiClientError &&
      err.status === 401 &&
      !err.message.toLowerCase().includes('password') &&
      refreshToken
    ) {
      try {
        const refreshed = await apiClient.refresh({ refreshToken });
        const result = await apiClient.deleteAccount(refreshed.tokens.accessToken, parsed.data);
        clearSessionCookies(cookieStore);
        return noStoreJson({ data: result }, 200);
      } catch (retryErr) {
        if (retryErr instanceof ApiClientError && retryErr.status === 401) {
          // Wrong password should keep session cookies intact only if refresh succeeded;
          // if refresh failed with 401 token error, clear cookies.
          if (retryErr.message !== 'Invalid account password.') {
            clearSessionCookies(cookieStore);
          }
        }
        return apiErrorToResponse(retryErr);
      }
    }

    return apiErrorToResponse(err);
  }
}
