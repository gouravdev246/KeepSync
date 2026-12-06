import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { isAllowedBffSegments } from '../src/app/api/bff/[...path]/route';
import { sanitizeRedirectPath } from '../src/lib/env';
import { ACCESS_COOKIE_NAME } from '../src/lib/session';
import { proxy } from '../src/proxy';

describe('Dashboard protected route proxy & BFF allowlist', () => {
  it('redirects unauthenticated requests on protected paths to /login with next param', () => {
    const req = new NextRequest('http://localhost:3000/devices/abc123/usage');
    const res = proxy(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/login?next=%2Fdevices%2Fabc123%2Fusage',
    );
  });

  it('redirects unauthenticated root requests to /login and authenticated auth-page requests to /devices', () => {
    const rootRes = proxy(new NextRequest('http://localhost:3000/'));
    expect(rootRes.status).toBe(307);
    expect(rootRes.headers.get('location')).toBe('http://localhost:3000/login');

    const authedLoginReq = new NextRequest('http://localhost:3000/login', {
      headers: { cookie: `${ACCESS_COOKIE_NAME}=jwt-token` },
    });
    const authedLoginRes = proxy(authedLoginReq);
    expect(authedLoginRes.status).toBe(307);
    expect(authedLoginRes.headers.get('location')).toBe('http://localhost:3000/devices');
  });

  it('sets no-store cache headers on authenticated protected routes', () => {
    const req = new NextRequest('http://localhost:3000/devices', {
      headers: { cookie: `${ACCESS_COOKIE_NAME}=jwt-token` },
    });
    const res = proxy(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('validates redirect paths and BFF proxy allowlist strictly', () => {
    expect(sanitizeRedirectPath('/devices/123')).toBe('/devices/123');
    expect(sanitizeRedirectPath('https://evil.example')).toBe('/devices');
    expect(sanitizeRedirectPath('//evil.example')).toBe('/devices');

    expect(isAllowedBffSegments(['devices', '123', 'shares'])).toBe(true);
    expect(isAllowedBffSegments(['pairing', 'accept'])).toBe(true);
    expect(isAllowedBffSegments(['auth', 'me'])).toBe(true);
    expect(isAllowedBffSegments(['account', 'export'])).toBe(true);
    expect(isAllowedBffSegments(['account'])).toBe(false);
    expect(isAllowedBffSegments(['account', 'admin'])).toBe(false);
    expect(isAllowedBffSegments(['auth', 'login'])).toBe(false);
    expect(isAllowedBffSegments(['devices', '..', 'admin'])).toBe(false);

    const accountUnauth = proxy(new NextRequest('http://localhost:3000/account'));
    expect(accountUnauth.status).toBe(307);
    expect(accountUnauth.headers.get('location')).toBe(
      'http://localhost:3000/login?next=%2Faccount',
    );
    const accountAuthed = proxy(
      new NextRequest('http://localhost:3000/account', {
        headers: { cookie: `${ACCESS_COOKIE_NAME}=jwt-token` },
      }),
    );
    expect(accountAuthed.status).toBe(200);
    expect(accountAuthed.headers.get('cache-control')).toContain('no-store');
  });
});
