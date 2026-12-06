import { cookies } from 'next/headers';
import { registerRequestSchema } from '@togethertrack/shared-validation';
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

  const parsed = registerRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid registration details.',
        },
      },
      400,
    );
  }

  try {
    const apiClient = createServerApiClient();
    const session = await apiClient.register(parsed.data);
    const cookieStore = await cookies();
    writeSessionCookies(cookieStore, session.tokens);
    return noStoreJson({ user: session.user }, 201);
  } catch (err) {
    return apiErrorToResponse(err);
  }
}
