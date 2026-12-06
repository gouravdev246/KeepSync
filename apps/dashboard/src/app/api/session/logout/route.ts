import { cookies } from 'next/headers';
import { noStoreJson } from '@/lib/bffResponse';
import { clearSessionCookies, createServerApiClient, REFRESH_COOKIE_NAME } from '@/lib/session';

export async function POST(): Promise<Response> {
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;

  if (refreshToken) {
    try {
      const apiClient = createServerApiClient();
      await apiClient.logout({ refreshToken });
    } catch {
      // Best-effort upstream revocation; cookies are always cleared locally below.
    }
  }

  clearSessionCookies(cookieStore);
  return noStoreJson({ loggedOut: true }, 200);
}
