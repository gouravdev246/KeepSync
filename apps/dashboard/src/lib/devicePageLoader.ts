import type { DeviceSummary, PublicUser } from '@togethertrack/shared-types';
import { ApiClientError, type TogetherTrackApiClient } from './apiClient';
import { requireServerSession } from './session';

export type DevicePageResult =
  | {
      ok: true;
      user: PublicUser;
      accessToken: string;
      apiClient: TogetherTrackApiClient;
      device: DeviceSummary;
    }
  | {
      ok: false;
      user: PublicUser;
      errorVariant: 'permission_denied' | 'empty' | 'error';
      errorTitle: string;
      errorMessage: string;
    };

export async function loadDeviceForPage(
  deviceId: string,
  currentPath: string,
): Promise<DevicePageResult> {
  const { user, accessToken, apiClient } = await requireServerSession(currentPath);

  try {
    const device = await apiClient.getDevice(accessToken, deviceId);
    return {
      ok: true,
      user,
      accessToken,
      apiClient,
      device,
    };
  } catch (err) {
    if (err instanceof ApiClientError) {
      if (err.status === 403) {
        return {
          ok: false,
          user,
          errorVariant: 'permission_denied',
          errorTitle: 'Device access unavailable',
          errorMessage:
            'You do not have active permission to view this device. A share may be pending owner confirmation or revoked.',
        };
      }
      if (err.status === 404) {
        return {
          ok: false,
          user,
          errorVariant: 'empty',
          errorTitle: 'Device not found',
          errorMessage: 'This device does not exist or has been unlinked by its owner.',
        };
      }
      return {
        ok: false,
        user,
        errorVariant: 'error',
        errorTitle: 'Unable to load device',
        errorMessage: err.message,
      };
    }

    return {
      ok: false,
      user,
      errorVariant: 'error',
      errorTitle: 'Unable to load device',
      errorMessage: 'An unexpected error occurred while contacting the API.',
    };
  }
}
