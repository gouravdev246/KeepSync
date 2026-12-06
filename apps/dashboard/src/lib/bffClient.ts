import type {
  AcceptPairingRequest,
  AccountExportBundle,
  ApiErrorCode,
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
  PairingAcceptResponse,
  PairingCodeResponse,
  PublicUser,
  RegisterDeviceRequest,
  RegisterRequest,
  UpdateDeviceRequest,
  UpdateDeviceShareRequest,
  UsageDailyQueryParams,
  UsageDailyRecord,
} from '@togethertrack/shared-types';

export class BffClientError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;

  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'BffClientError';
    this.status = status;
    this.code = code;
  }
}

async function callJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    cache: 'no-store',
  });

  const payload = (await response.json()) as {
    data?: T;
    user?: PublicUser;
    loggedOut?: boolean;
    error?: { code: ApiErrorCode; message: string };
  };

  if (!response.ok || payload.error) {
    throw new BffClientError(
      response.status,
      payload.error?.code ?? 'INTERNAL_ERROR',
      payload.error?.message ?? 'Request failed.',
    );
  }

  return (payload.data ?? payload) as T;
}

export const bffClient = {
  login(input: LoginRequest): Promise<{ user: PublicUser }> {
    return callJson<{ user: PublicUser }>('/api/session/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  register(input: RegisterRequest): Promise<{ user: PublicUser }> {
    return callJson<{ user: PublicUser }>('/api/session/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  logout(): Promise<{ loggedOut: boolean }> {
    return callJson<{ loggedOut: boolean }>('/api/session/logout', {
      method: 'POST',
    });
  },

  async registerDevice(input: RegisterDeviceRequest): Promise<DeviceSummary> {
    const res = await callJson<{ device: DeviceSummary }>('/api/bff/devices', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.device;
  },

  async updateDevice(deviceId: string, input: UpdateDeviceRequest): Promise<DeviceSummary> {
    const res = await callJson<{ device: DeviceSummary }>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.device;
  },

  async unlinkDevice(deviceId: string): Promise<DeviceSummary> {
    const res = await callJson<{ device: DeviceSummary }>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}`,
      {
        method: 'DELETE',
      },
    );
    return res.device;
  },

  createPairingCode(deviceId: string): Promise<PairingCodeResponse> {
    return callJson<PairingCodeResponse>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/pairing-codes`,
      {
        method: 'POST',
      },
    );
  },

  acceptPairingCode(input: AcceptPairingRequest): Promise<PairingAcceptResponse> {
    return callJson<PairingAcceptResponse>('/api/bff/pairing/accept', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateDeviceShare(
    deviceId: string,
    shareId: string,
    input: UpdateDeviceShareRequest,
  ): Promise<DeviceShareSummary> {
    const res = await callJson<{ share: DeviceShareSummary }>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/shares/${encodeURIComponent(shareId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.share;
  },

  async revokeDeviceShare(deviceId: string, shareId: string): Promise<DeviceShareSummary> {
    const res = await callJson<{ share: DeviceShareSummary }>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/shares/${encodeURIComponent(shareId)}`,
      {
        method: 'DELETE',
      },
    );
    return res.share;
  },

  getUsageDaily(
    deviceId: string,
    query: UsageDailyQueryParams = {},
  ): Promise<{ summaries: UsageDailyRecord[]; retentionDays?: number }> {
    const search = new URLSearchParams();
    if (query.from) search.set('from', query.from);
    if (query.to) search.set('to', query.to);
    if (query.days !== undefined) search.set('days', String(query.days));
    const querySuffix = search.size > 0 ? `?${search.toString()}` : '';

    return callJson<{ summaries: UsageDailyRecord[]; retentionDays?: number }>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/usage-daily${querySuffix}`,
      { method: 'GET' },
    );
  },

  getLocationHistory(
    deviceId: string,
    query: LocationHistoryQueryParams = {},
  ): Promise<{ points: LocationPointRecord[]; retentionDays?: number }> {
    const search = new URLSearchParams();
    if (query.from) search.set('from', query.from);
    if (query.to) search.set('to', query.to);
    if (query.limit !== undefined) search.set('limit', String(query.limit));
    const querySuffix = search.size > 0 ? `?${search.toString()}` : '';

    return callJson<{ points: LocationPointRecord[]; retentionDays?: number }>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/location-history${querySuffix}`,
      { method: 'GET' },
    );
  },

  deleteLocationHistory(deviceId: string): Promise<DeleteLocationHistoryResponse> {
    return callJson<DeleteLocationHistoryResponse>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/location-history`,
      { method: 'DELETE' },
    );
  },

  deleteUsageDaily(deviceId: string): Promise<DeleteUsageHistoryResponse> {
    return callJson<DeleteUsageHistoryResponse>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/usage-daily`,
      { method: 'DELETE' },
    );
  },

  deleteDeviceData(deviceId: string): Promise<DeleteDeviceDataResponse> {
    return callJson<DeleteDeviceDataResponse>(
      `/api/bff/devices/${encodeURIComponent(deviceId)}/data`,
      { method: 'DELETE' },
    );
  },

  exportDeviceData(deviceId: string): Promise<DeviceExportBundle> {
    return callJson<DeviceExportBundle>(`/api/bff/devices/${encodeURIComponent(deviceId)}/export`, {
      method: 'GET',
    });
  },

  exportAccountData(): Promise<AccountExportBundle> {
    return callJson<AccountExportBundle>('/api/bff/account/export', { method: 'GET' });
  },

  deleteAccount(payload: DeleteAccountRequest): Promise<DeleteAccountResponse> {
    return callJson<DeleteAccountResponse>('/api/session/account', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
  },
};
