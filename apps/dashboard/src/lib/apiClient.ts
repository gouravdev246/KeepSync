import type {
  AcceptPairingRequest,
  AccountExportBundle,
  ApiErrorCode,
  ApiResponse,
  AuthSessionResponse,
  ConsentEventRecord,
  DeleteAccountRequest,
  DeleteAccountResponse,
  DeleteDeviceDataResponse,
  DeleteLocationHistoryResponse,
  DeleteUsageHistoryResponse,
  DeviceExportBundle,
  DeviceShareSummary,
  DeviceSummary,
  LocationHistoryQueryParams,
  LocationPointRecord,
  LoginRequest,
  LogoutRequest,
  LogoutResponse,
  PairingAcceptResponse,
  PairingCodeResponse,
  PublicUser,
  RefreshTokenRequest,
  RegisterDeviceRequest,
  RegisterRequest,
  ShareScope,
  UpdateDeviceRequest,
  UpdateDeviceShareRequest,
  UsageDailyQueryParams,
  UsageDailyRecord,
} from '@togethertrack/shared-types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly requestId?: string;

  constructor(status: number, code: ApiErrorCode, message: string, requestId?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    if (requestId !== undefined) {
      this.requestId = requestId;
    }
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  accessToken?: string;
  body?: unknown;
}

export class TogetherTrackApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (options.accessToken) {
      headers['Authorization'] = `Bearer ${options.accessToken}`;
    }

    let serializedBody: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(options.body);
    }

    const response = await this.fetchImpl(`${this.baseUrl}${normalizedPath}`, {
      method: options.method ?? 'GET',
      headers,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
      cache: 'no-store',
    });

    let envelope: ApiResponse<T> | null = null;
    try {
      envelope = (await response.json()) as ApiResponse<T>;
    } catch {
      throw new ApiClientError(
        response.status,
        'INTERNAL_ERROR',
        `Unexpected non-JSON response (${response.status}) from API.`,
      );
    }

    if (!response.ok || !envelope || envelope.error !== null) {
      const code = envelope?.error?.code ?? 'INTERNAL_ERROR';
      const message =
        envelope?.error?.message ?? `Request failed with HTTP status ${response.status}.`;
      throw new ApiClientError(response.status, code, message, envelope?.requestId);
    }

    return envelope.data;
  }

  register(payload: RegisterRequest): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('/auth/register', {
      method: 'POST',
      body: payload,
    });
  }

  login(payload: LoginRequest): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      body: payload,
    });
  }

  refresh(payload: RefreshTokenRequest): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>('/auth/refresh', {
      method: 'POST',
      body: payload,
    });
  }

  logout(payload: LogoutRequest): Promise<LogoutResponse> {
    return this.request<LogoutResponse>('/auth/logout', {
      method: 'POST',
      body: payload,
    });
  }

  async getMe(accessToken: string): Promise<PublicUser> {
    const res = await this.request<{ user: PublicUser }>('/auth/me', { accessToken });
    return res.user;
  }

  async listDevices(accessToken: string): Promise<DeviceSummary[]> {
    const res = await this.request<{ devices: DeviceSummary[] }>('/devices', { accessToken });
    return res.devices;
  }

  async registerDevice(
    accessToken: string,
    payload: RegisterDeviceRequest,
  ): Promise<DeviceSummary> {
    const res = await this.request<{ device: DeviceSummary }>('/devices', {
      method: 'POST',
      accessToken,
      body: payload,
    });
    return res.device;
  }

  async getDevice(accessToken: string, deviceId: string): Promise<DeviceSummary> {
    const res = await this.request<{ device: DeviceSummary }>(
      `/devices/${encodeURIComponent(deviceId)}`,
      { accessToken },
    );
    return res.device;
  }

  async updateDevice(
    accessToken: string,
    deviceId: string,
    payload: UpdateDeviceRequest,
  ): Promise<DeviceSummary> {
    const res = await this.request<{ device: DeviceSummary }>(
      `/devices/${encodeURIComponent(deviceId)}`,
      { method: 'PATCH', accessToken, body: payload },
    );
    return res.device;
  }

  async unlinkDevice(accessToken: string, deviceId: string): Promise<DeviceSummary> {
    const res = await this.request<{ device: DeviceSummary }>(
      `/devices/${encodeURIComponent(deviceId)}`,
      { method: 'DELETE', accessToken },
    );
    return res.device;
  }

  async listConsentEvents(accessToken: string, deviceId: string): Promise<ConsentEventRecord[]> {
    const res = await this.request<{ events: ConsentEventRecord[] }>(
      `/devices/${encodeURIComponent(deviceId)}/consent-events`,
      { accessToken },
    );
    return res.events;
  }

  createPairingCode(accessToken: string, deviceId: string): Promise<PairingCodeResponse> {
    return this.request<PairingCodeResponse>(
      `/devices/${encodeURIComponent(deviceId)}/pairing-codes`,
      { method: 'POST', accessToken },
    );
  }

  acceptPairingCode(
    accessToken: string,
    payload: AcceptPairingRequest,
  ): Promise<PairingAcceptResponse> {
    return this.request<PairingAcceptResponse>('/pairing/accept', {
      method: 'POST',
      accessToken,
      body: payload,
    });
  }

  async listDeviceShares(accessToken: string, deviceId: string): Promise<DeviceShareSummary[]> {
    const res = await this.request<{ shares: DeviceShareSummary[] }>(
      `/devices/${encodeURIComponent(deviceId)}/shares`,
      { accessToken },
    );
    return res.shares;
  }

  async updateDeviceShare(
    accessToken: string,
    deviceId: string,
    shareId: string,
    payload: UpdateDeviceShareRequest,
  ): Promise<DeviceShareSummary> {
    const res = await this.request<{ share: DeviceShareSummary }>(
      `/devices/${encodeURIComponent(deviceId)}/shares/${encodeURIComponent(shareId)}`,
      { method: 'PATCH', accessToken, body: payload },
    );
    return res.share;
  }

  async revokeDeviceShare(
    accessToken: string,
    deviceId: string,
    shareId: string,
  ): Promise<DeviceShareSummary> {
    const res = await this.request<{ share: DeviceShareSummary }>(
      `/devices/${encodeURIComponent(deviceId)}/shares/${encodeURIComponent(shareId)}`,
      { method: 'DELETE', accessToken },
    );
    return res.share;
  }

  async getUsageDaily(
    accessToken: string,
    deviceId: string,
    query: UsageDailyQueryParams = {},
  ): Promise<{
    summaries: UsageDailyRecord[];
    retentionDays?: number;
    endpointAvailable: boolean;
  }> {
    const search = new URLSearchParams();
    if (query.from) search.set('from', query.from);
    if (query.to) search.set('to', query.to);
    if (query.days !== undefined) search.set('days', String(query.days));
    const querySuffix = search.size > 0 ? `?${search.toString()}` : '';

    try {
      const res = await this.request<{ summaries: UsageDailyRecord[]; retentionDays?: number }>(
        `/devices/${encodeURIComponent(deviceId)}/usage-daily${querySuffix}`,
        { accessToken },
      );
      return {
        summaries: res.summaries,
        ...(res.retentionDays !== undefined ? { retentionDays: res.retentionDays } : {}),
        endpointAvailable: true,
      };
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 404 || err.status === 501)) {
        return { summaries: [], endpointAvailable: false };
      }
      throw err;
    }
  }

  async getLocationHistory(
    accessToken: string,
    deviceId: string,
    query: LocationHistoryQueryParams = {},
  ): Promise<{
    points: LocationPointRecord[];
    retentionDays?: number;
    endpointAvailable: boolean;
  }> {
    const search = new URLSearchParams();
    if (query.from) search.set('from', query.from);
    if (query.to) search.set('to', query.to);
    if (query.limit !== undefined) search.set('limit', String(query.limit));
    const querySuffix = search.size > 0 ? `?${search.toString()}` : '';

    try {
      const res = await this.request<{ points: LocationPointRecord[]; retentionDays?: number }>(
        `/devices/${encodeURIComponent(deviceId)}/location-history${querySuffix}`,
        { accessToken },
      );
      return {
        points: res.points,
        ...(res.retentionDays !== undefined ? { retentionDays: res.retentionDays } : {}),
        endpointAvailable: true,
      };
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 404 || err.status === 501)) {
        return { points: [], endpointAvailable: false };
      }
      throw err;
    }
  }

  deleteLocationHistory(
    accessToken: string,
    deviceId: string,
  ): Promise<DeleteLocationHistoryResponse> {
    return this.request<DeleteLocationHistoryResponse>(
      `/devices/${encodeURIComponent(deviceId)}/location-history`,
      { method: 'DELETE', accessToken },
    );
  }

  deleteUsageDaily(accessToken: string, deviceId: string): Promise<DeleteUsageHistoryResponse> {
    return this.request<DeleteUsageHistoryResponse>(
      `/devices/${encodeURIComponent(deviceId)}/usage-daily`,
      { method: 'DELETE', accessToken },
    );
  }

  deleteDeviceData(accessToken: string, deviceId: string): Promise<DeleteDeviceDataResponse> {
    return this.request<DeleteDeviceDataResponse>(`/devices/${encodeURIComponent(deviceId)}/data`, {
      method: 'DELETE',
      accessToken,
    });
  }

  exportDeviceData(accessToken: string, deviceId: string): Promise<DeviceExportBundle> {
    return this.request<DeviceExportBundle>(`/devices/${encodeURIComponent(deviceId)}/export`, {
      accessToken,
    });
  }

  exportAccountData(accessToken: string): Promise<AccountExportBundle> {
    return this.request<AccountExportBundle>('/account/export', { accessToken });
  }

  deleteAccount(
    accessToken: string,
    payload: DeleteAccountRequest,
  ): Promise<DeleteAccountResponse> {
    return this.request<DeleteAccountResponse>('/account', {
      method: 'DELETE',
      accessToken,
      body: payload,
    });
  }
}

export function formatShareScopeLabel(scope: ShareScope): string {
  switch (scope) {
    case 'usage':
      return 'Screen-time & app-usage summaries';
    case 'location':
      return 'Optional location history';
  }
}
