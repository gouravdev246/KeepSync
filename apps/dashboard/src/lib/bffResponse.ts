import { NextResponse } from 'next/server';
import type { ApiErrorCode } from '@togethertrack/shared-types';
import { ApiClientError } from './apiClient';

export function noStoreJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}

export function apiErrorToResponse(err: unknown): NextResponse {
  if (err instanceof ApiClientError) {
    return noStoreJson(
      {
        error: {
          code: err.code,
          message: err.message,
        },
      },
      err.status,
    );
  }

  return noStoreJson(
    {
      error: {
        code: 'INTERNAL_ERROR' satisfies ApiErrorCode,
        message: 'Unable to reach TogetherTrack API service.',
      },
    },
    502,
  );
}
