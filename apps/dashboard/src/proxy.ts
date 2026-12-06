import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from './lib/session';

const AUTH_ROUTES = new Set(['/login', '/register']);
const PROTECTED_PREFIXES = ['/devices', '/pairing', '/account'];

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const hasSessionCookie =
    request.cookies.has(ACCESS_COOKIE_NAME) || request.cookies.has(REFRESH_COOKIE_NAME);

  if (pathname === '/') {
    const target = hasSessionCookie ? '/devices' : '/login';
    return NextResponse.redirect(new URL(target, request.url));
  }

  if (AUTH_ROUTES.has(pathname) && hasSessionCookie) {
    return NextResponse.redirect(new URL('/devices', request.url));
  }

  if (isProtectedPath(pathname) && !hasSessionCookie) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.next();
  if (isProtectedPath(pathname)) {
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
  return response;
}

export const config = {
  matcher: ['/', '/login', '/register', '/devices/:path*', '/pairing/:path*', '/account/:path*'],
};
