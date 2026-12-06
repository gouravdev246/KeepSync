'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { loginRequestSchema, registerRequestSchema } from '@togethertrack/shared-validation';
import { BffClientError, bffClient } from '@/lib/bffClient';
import { sanitizeRedirectPath } from '@/lib/env';

export interface AuthFormProps {
  mode: 'login' | 'register';
  nextPath?: string;
}

export function AuthForm({ mode, nextPath }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const safeNext = sanitizeRedirectPath(nextPath, '/devices');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const schema = mode === 'login' ? loginRequestSchema : registerRequestSchema;
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await bffClient.login(parsed.data);
      } else {
        await bffClient.register(parsed.data);
      }
      router.push(safeNext);
      router.refresh();
    } catch (err) {
      if (err instanceof BffClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Unable to reach server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2 text-teal-800">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          <span className="text-lg font-semibold">TogetherTrack</span>
        </div>

        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          {mode === 'login' ? 'Sign in to dashboard' : 'Create TogetherTrack account'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          View only devices and activity categories explicitly shared with you by the device owner.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">
              Email address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={mode === 'register' ? 12 : 1}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
            {mode === 'register' && (
              <p className="mt-1 text-xs text-slate-500">Minimum 12 characters.</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          {mode === 'login' ? (
            <>
              Need an account?{' '}
              <Link href="/register" className="font-semibold text-teal-700 hover:underline">
                Register here
              </Link>
            </>
          ) : (
            <>
              Already registered?{' '}
              <Link href="/login" className="font-semibold text-teal-700 hover:underline">
                Sign in
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
