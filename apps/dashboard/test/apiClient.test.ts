import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, TogetherTrackApiClient } from '../src/lib/apiClient';

describe('TogetherTrackApiClient', () => {
  it('propagates 403 forbidden error when a revoked viewer accesses a device', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: null,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have active viewer access to this device.',
          },
          requestId: 'req-revoked-1',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = new TogetherTrackApiClient({
      baseUrl: 'http://localhost:4000/api/v1',
      fetchImpl: fetchMock,
    });

    await expect(client.getDevice('token-123', 'dev-1')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 403,
      code: 'FORBIDDEN',
      requestId: 'req-revoked-1',
    });
  });

  it('handles unimplemented usage endpoint gracefully while throwing 403 scope errors', async () => {
    const notReadyFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: null,
          error: { code: 'NOT_FOUND', message: 'Not implemented yet' },
          requestId: 'req-1',
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const clientNotReady = new TogetherTrackApiClient({
      baseUrl: 'http://localhost:4000/api/v1',
      fetchImpl: notReadyFetch,
    });
    await expect(clientNotReady.getUsageDaily('tok', 'dev-1')).resolves.toEqual({
      summaries: [],
      endpointAvailable: false,
    });

    const scopeDeniedFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: null,
          error: {
            code: 'PERMISSION_SCOPE_REQUIRED',
            message: 'This viewer is not authorized to access this data.',
          },
          requestId: 'req-2',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const clientDenied = new TogetherTrackApiClient({
      baseUrl: 'http://localhost:4000/api/v1',
      fetchImpl: scopeDeniedFetch,
    });
    await expect(clientDenied.getUsageDaily('tok', 'dev-1')).rejects.toBeInstanceOf(ApiClientError);
  });
});
