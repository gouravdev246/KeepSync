import { describe, expect, it, vi } from 'vitest';
import { MobileApiClient, type MobileApiError } from '../src/services/mobileApiClient';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('MobileApiClient', () => {
  it('enforces HTTPS for non-local URLs and validates login/register payloads', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = new MobileApiClient({ fetchImpl: fetchMock });

    await expect(
      client.login('http://api.keepsync.bemylove.in/api/v1', {
        email: 'owner@example.com',
        password: 'password-1234',
      }),
    ).rejects.toThrow(/HTTPS is required/i);

    await expect(
      client.register('https://api.keepsync.bemylove.in/api/v1', {
        email: 'owner@example.com',
        password: 'short',
      }),
    ).rejects.toThrow(/at least 12 characters/i);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signs in, generates pairing codes, and automatically refreshes expired access tokens once', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1st call: createPairingCode returns 401
      .mockResolvedValueOnce(
        jsonResponse(401, {
          data: null,
          error: { code: 'UNAUTHORIZED', message: 'Token expired.' },
          requestId: 'req-1',
        }),
      )
      // 2nd call: /auth/refresh succeeds
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: {
            user: {
              id: 'user-1',
              email: 'owner@example.com',
              roles: ['sharer', 'viewer'],
              createdAt: '2026-12-07T00:00:00.000Z',
            },
            tokens: {
              accessToken: 'access-new',
              refreshToken: 'refresh-new',
              tokenType: 'Bearer',
              expiresInSeconds: 900,
            },
          },
          error: null,
          requestId: 'req-2',
        }),
      )
      // 3rd call: retried createPairingCode succeeds
      .mockResolvedValueOnce(
        jsonResponse(201, {
          data: {
            deviceId: '507f1f77bcf86cd799439011',
            pairingCode: 'PAIR-8472',
            qrPayload: 'togethertrack://pair?code=PAIR-8472',
            expiresAt: '2026-12-07T00:10:00.000Z',
            expiresInSeconds: 600,
          },
          error: null,
          requestId: 'req-3',
        }),
      );

    const onTokensRefreshed = vi.fn();
    const client = new MobileApiClient({ fetchImpl: fetchMock });

    const code = await client.createPairingCode(
      {
        apiBaseUrl: 'https://api.keepsync.bemylove.in/api/v1/',
        accessToken: 'access-old',
        refreshToken: 'refresh-old-token-value',
      },
      '507f1f77bcf86cd799439011',
      onTokensRefreshed,
    );

    expect(code.pairingCode).toBe('PAIR-8472');
    expect(onTokensRefreshed).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.keepsync.bemylove.in/api/v1/devices/507f1f77bcf86cd799439011/pairing-codes',
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://api.keepsync.bemylove.in/api/v1/auth/refresh',
    );
  });

  it('coalesces concurrent 401 token refreshes into a single /auth/refresh request', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // Initial parallel getMe + listDevices both receive 401
      .mockResolvedValueOnce(
        jsonResponse(401, {
          data: null,
          error: { code: 'UNAUTHORIZED', message: 'Expired' },
          requestId: 'req-1',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(401, {
          data: null,
          error: { code: 'UNAUTHORIZED', message: 'Expired' },
          requestId: 'req-2',
        }),
      )
      // Single /auth/refresh succeeds
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: {
            user: {
              id: 'user-1',
              email: 'owner@example.com',
              roles: ['sharer', 'viewer'],
              createdAt: '2026-12-07T00:00:00.000Z',
            },
            tokens: {
              accessToken: 'access-rotated',
              refreshToken: 'refresh-rotated',
              tokenType: 'Bearer',
              expiresInSeconds: 3600,
            },
          },
          error: null,
          requestId: 'req-3',
        }),
      )
      // Retried getMe and listDevices both succeed
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: {
            user: {
              id: 'user-1',
              email: 'owner@example.com',
              roles: ['sharer', 'viewer'],
              createdAt: '2026-12-07T00:00:00.000Z',
            },
          },
          error: null,
          requestId: 'req-4',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          data: { devices: [] },
          error: null,
          requestId: 'req-5',
        }),
      );

    const onTokensRefreshed = vi.fn();
    const client = new MobileApiClient({ fetchImpl: fetchMock });
    const session = {
      apiBaseUrl: 'https://api.keepsync.bemylove.in/api/v1',
      accessToken: 'expired-access',
      refreshToken: 'refresh-token-value',
    };

    const [me, devices] = await Promise.all([
      client.getMe(session, onTokensRefreshed),
      client.listDevices(session, onTokensRefreshed),
    ]);

    expect(me.email).toBe('owner@example.com');
    expect(devices).toEqual([]);
    expect(onTokensRefreshed).toHaveBeenCalledTimes(1);
    const refreshCalls = fetchMock.mock.calls.filter((call) =>
      String(call[0]).endsWith('/auth/refresh'),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it('surfaces typed API errors when registration or confirmation fails', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(409, {
        data: null,
        error: { code: 'CONFLICT', message: 'Email is already registered.' },
        requestId: 'req-err',
      }),
    );

    const client = new MobileApiClient({ fetchImpl: fetchMock });

    await expect(
      client.register('https://api.keepsync.bemylove.in/api/v1', {
        email: 'owner@example.com',
        password: 'VeryStrongPassword123',
      }),
    ).rejects.toEqual(
      expect.objectContaining<Partial<MobileApiError>>({
        status: 409,
        code: 'CONFLICT',
        message: 'Email is already registered.',
      }),
    );
  });
});
