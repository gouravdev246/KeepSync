'use client';

import { StateNotice } from '@/components/StatusPrimitives';

export default function DevicesError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <StateNotice
        variant="error"
        title="Unable to render devices workspace"
        description={error.message || 'An unexpected error occurred.'}
        action={
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
          >
            Try again
          </button>
        }
      />
    </div>
  );
}
