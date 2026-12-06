import { cookies } from 'next/headers';
import { loginRequestSchema } from '@togethertrack/shared-validation';
import { apiErrorToResponse, noStoreJson } from '@/lib/bffResponse';
import { createServerApiClient, writeSessionCookies } from '@/lib/session';

export async function POST(request: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return noStoreJson(
      { error: { code: 'VALIDATION_ERROR', message: 'Malformed JSON body.' } },
      400,
    );
  }

  const parsed = loginRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid login credentials.',
        },
      },
      400,
    );
  }

  try {
    const apiClient = createServerApiClient();
    const session = await apiClient.login(parsed.data);
    const cookieStore = await cookies();
    writeSessionCookies(cookieStore, session.tokens);
    return noStoreJson({ user: session.user }, 200);
  } catch (err) {
    return apiErrorToResponse(err);
  }
}
