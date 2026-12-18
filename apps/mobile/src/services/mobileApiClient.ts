import type {
  ApiResponse,
  AuthSessionResponse,
  DeviceShareSummary,
  DeviceSummary,
  LoginRequest,
  PairingCodeResponse,
  PublicUser,
  RegisterDeviceRequest,
  RegisterRequest,
  UpdateDeviceRequest,
  UpdateDeviceShareRequest,
} from '@togethertrack/shared-types';
import { isApiErrorResponse } from '@togethertrack/shared-types';
import {
  loginRequestSchema,
  registerDeviceRequestSchema,
  registerRequestSchema,
  updateDeviceRequestSchema,
  updateDeviceShareRequestSchema,
} from '@togethertrack/shared-validation';
import { assertSecureApiBaseUrl } from './usageSyncService';

export const DEFAULT_MOBILE_API_BASE_URL = 'https://api.keepsync.bemylove.in/api/v1';
const REQUEST_TIMEOUT_MS = 15_000;

export interface MobileApiSessionAuth {
  apiBaseUrl: string;
  accessToken: string;
  refreshToken: string;
}

export type TokensRefreshedHandler = (nextSession: AuthSessionResponse) => Promise<void> | void;
export type NativeRefreshHandler = (
  session: MobileApiSessionAuth,
) => Promise<MobileApiSessionAuth | null>;

export class MobileApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'MobileApiError';
    this.status = status;
    this.code = code;
  }
}

export interface MobileApiClientOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class MobileApiClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly nativeRefreshHandler: NativeRefreshHandler | null;
  private readonly inFlightRefreshes = new Map<string, Promise<string>>();

  constructor(
    options: MobileApiClientOptions & { nativeRefreshHandler?: NativeRefreshHandler } = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.nativeRefreshHandler = options.nativeRefreshHandler ?? null;
  }

  async login(apiBaseUrl: string, input: LoginRequest): Promise<AuthSessionResponse> {
    const validatedUrl = assertSecureApiBaseUrl(apiBaseUrl);
    const parsed = loginRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new MobileApiError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid login input.',
      );
    }

    return this.request<AuthSessionResponse>(validatedUrl, '/auth/login', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
  }

  async register(apiBaseUrl: string, input: RegisterRequest): Promise<AuthSessionResponse> {
    const validatedUrl = assertSecureApiBaseUrl(apiBaseUrl);
    const parsed = registerRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new MobileApiError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid registration details.',
      );
    }

    return this.request<AuthSessionResponse>(validatedUrl, '/auth/register', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
  }

  async refresh(apiBaseUrl: string, refreshToken: string): Promise<AuthSessionResponse> {
    const validatedUrl = assertSecureApiBaseUrl(apiBaseUrl);
    return this.request<AuthSessionResponse>(validatedUrl, '/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
  }

  async logout(apiBaseUrl: string, refreshToken: string): Promise<void> {
    const validatedUrl = assertSecureApiBaseUrl(apiBaseUrl);
    await this.request<{ loggedOut: boolean }>(validatedUrl, '/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
  }

  async getMe(
    session: MobileApiSessionAuth,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<PublicUser> {
    const data = await this.requestWithRefresh<{ user: PublicUser }>(
      session,
      '/auth/me',
      { method: 'GET' },
      onTokensRefreshed,
    );
    return data.user;
  }

  async listDevices(
    session: MobileApiSessionAuth,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<DeviceSummary[]> {
    const data = await this.requestWithRefresh<{ devices: DeviceSummary[] }>(
      session,
      '/devices',
      { method: 'GET' },
      onTokensRefreshed,
    );
    return data.devices;
  }

  async registerDevice(
    session: MobileApiSessionAuth,
    input: RegisterDeviceRequest,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<DeviceSummary> {
    const parsed = registerDeviceRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new MobileApiError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid device details.',
      );
    }

    const data = await this.requestWithRefresh<{ device: DeviceSummary }>(
      session,
      '/devices',
      {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      },
      onTokensRefreshed,
    );
    return data.device;
  }

  async updateDevice(
    session: MobileApiSessionAuth,
    deviceId: string,
    input: UpdateDeviceRequest,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<DeviceSummary> {
    const parsed = updateDeviceRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new MobileApiError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid device update.',
      );
    }

    const data = await this.requestWithRefresh<{ device: DeviceSummary }>(
      session,
      `/devices/${encodeURIComponent(deviceId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(parsed.data),
      },
      onTokensRefreshed,
    );
    return data.device;
  }

  async createPairingCode(
    session: MobileApiSessionAuth,
    deviceId: string,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<PairingCodeResponse> {
    return this.requestWithRefresh<PairingCodeResponse>(
      session,
      `/devices/${encodeURIComponent(deviceId)}/pairing-codes`,
      { method: 'POST', body: JSON.stringify({}) },
      onTokensRefreshed,
    );
  }

  async listDeviceShares(
    session: MobileApiSessionAuth,
    deviceId: string,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<DeviceShareSummary[]> {
    const data = await this.requestWithRefresh<{ shares: DeviceShareSummary[] }>(
      session,
      `/devices/${encodeURIComponent(deviceId)}/shares`,
      { method: 'GET' },
      onTokensRefreshed,
    );
    return data.shares;
  }

  async updateDeviceShare(
    session: MobileApiSessionAuth,
    deviceId: string,
    shareId: string,
    input: UpdateDeviceShareRequest,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<DeviceShareSummary> {
    const parsed = updateDeviceShareRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new MobileApiError(
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid viewer share update.',
      );
    }

    const data = await this.requestWithRefresh<{ share: DeviceShareSummary }>(
      session,
      `/devices/${encodeURIComponent(deviceId)}/shares/${encodeURIComponent(shareId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(parsed.data),
      },
      onTokensRefreshed,
    );
    return data.share;
  }

  async revokeDeviceShare(
    session: MobileApiSessionAuth,
    deviceId: string,
    shareId: string,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<DeviceShareSummary> {
    const data = await this.requestWithRefresh<{ share: DeviceShareSummary }>(
      session,
      `/devices/${encodeURIComponent(deviceId)}/shares/${encodeURIComponent(shareId)}`,
      { method: 'DELETE' },
      onTokensRefreshed,
    );
    return data.share;
  }

  private async requestWithRefresh<T>(
    session: MobileApiSessionAuth,
    path: string,
    init: RequestInit,
    onTokensRefreshed?: TokensRefreshedHandler,
  ): Promise<T> {
    const validatedUrl = assertSecureApiBaseUrl(session.apiBaseUrl);
    try {
      return await this.request<T>(validatedUrl, path, init, session.accessToken);
    } catch (err) {
      if (!(err instanceof MobileApiError) || err.status !== 401 || !session.refreshToken) {
        throw err;
      }

      const refreshKey = `${validatedUrl}|${session.refreshToken}`;
      let refreshPromise = this.inFlightRefreshes.get(refreshKey);
      if (!refreshPromise) {
        refreshPromise = (async () => {
          if (this.nativeRefreshHandler) {
            const nativeRefreshed = await this.nativeRefreshHandler({
              ...session,
              apiBaseUrl: validatedUrl,
            });
            if (nativeRefreshed) {
              return nativeRefreshed.accessToken;
            }
          }
          const refreshed = await this.refresh(validatedUrl, session.refreshToken);
          if (onTokensRefreshed) {
            await onTokensRefreshed(refreshed);
          }
          return refreshed.tokens.accessToken;
        })().finally(() => {
          this.inFlightRefreshes.delete(refreshKey);
        });
        this.inFlightRefreshes.set(refreshKey, refreshPromise);
      }

      const nextAccessToken = await refreshPromise;
      return this.request<T>(validatedUrl, path, init, nextAccessToken);
    }
  }

  private async request<T>(
    baseUrl: string,
    path: string,
    init: RequestInit,
    accessToken?: string,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      };

      const response = await this.fetchImpl(`${baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });

      const text = await response.text();
      let parsed: ApiResponse<T> | null = null;
      if (text.length > 0) {
        try {
          parsed = JSON.parse(text) as ApiResponse<T>;
        } catch {
          parsed = null;
        }
      }

      if (!response.ok || (parsed && isApiErrorResponse(parsed))) {
        const code = parsed && isApiErrorResponse(parsed) ? parsed.error.code : 'REQUEST_FAILED';
        const message =
          parsed && isApiErrorResponse(parsed)
            ? parsed.error.message
            : `Server request failed (${response.status}).`;
        throw new MobileApiError(response.status, code, message);
      }

      if (!parsed || parsed.data === null || parsed.data === undefined) {
        throw new MobileApiError(
          response.status,
          'INVALID_RESPONSE',
          'Server returned an unexpected empty response.',
        );
      }

      return parsed.data;
    } catch (err) {
      if (err instanceof MobileApiError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new MobileApiError(
          408,
          'TIMEOUT',
          'Request timed out. Check your internet connection.',
        );
      }
      throw new MobileApiError(
        0,
        'NETWORK_ERROR',
        err instanceof Error ? err.message : 'Unable to reach TogetherTrack API server.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
