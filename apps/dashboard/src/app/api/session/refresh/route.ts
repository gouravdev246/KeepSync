import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { sanitizeRedirectPath } from '@/lib/env';
import {
  clearSessionCookies,
  createServerApiClient,
  REFRESH_COOKIE_NAME,
  writeSessionCookies,
} from '@/lib/session';

export async function GET(request: NextRequest): Promise<Response> {
  const nextPath = sanitizeRedirectPath(request.nextUrl.searchParams.get('next'), '/devices');
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;

  if (!refreshToken) {
    clearSessionCookies(cookieStore);
    return NextResponse.redirect(new URL('/login', request.url));
  }

  try {
    const apiClient = createServerApiClient();
    const session = await apiClient.refresh({ refreshToken });
    writeSessionCookies(cookieStore, session.tokens);
    return NextResponse.redirect(new URL(nextPath, request.url));
  } catch {
    clearSessionCookies(cookieStore);
    return NextResponse.redirect(new URL('/login', request.url));
  }
}
