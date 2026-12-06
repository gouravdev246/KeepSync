import { describe, expect, it } from 'vitest';
import {
  deleteAccountRequestSchema,
  loginRequestSchema,
  logoutRequestSchema,
  refreshRequestSchema,
  registerRequestSchema,
} from '../src/index.js';

describe('auth validation schemas', () => {
  it('normalizes email and validates strong registration payloads', () => {
    const parsed = registerRequestSchema.safeParse({
      email: '  Alice@Example.COM ',
      password: 'CorrectHorseBattery99!',
      roles: ['sharer', 'viewer'],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.email).toBe('alice@example.com');
      expect(parsed.data.roles).toEqual(['sharer', 'viewer']);
    }
  });

  it('rejects short passwords, oversized passwords, duplicate roles, and extra properties', () => {
    expect(
      registerRequestSchema.safeParse({
        email: 'alice@example.com',
        password: 'short',
      }).success,
    ).toBe(false);

    expect(
      registerRequestSchema.safeParse({
        email: 'alice@example.com',
        password: 'x'.repeat(129),
      }).success,
    ).toBe(false);

    expect(
      registerRequestSchema.safeParse({
        email: 'alice@example.com',
        password: 'CorrectHorseBattery99!',
        roles: ['sharer', 'sharer'],
      }).success,
    ).toBe(false);

    expect(
      registerRequestSchema.safeParse({
        email: 'alice@example.com',
        password: 'CorrectHorseBattery99!',
        isAdmin: true,
      }).success,
    ).toBe(false);
  });

  it('validates login, refresh, and logout payloads strictly', () => {
    expect(
      loginRequestSchema.safeParse({
        email: 'USER@Example.com',
        password: 'any-nonempty-password',
      }).success,
    ).toBe(true);

    expect(
      refreshRequestSchema.safeParse({
        refreshToken: 'too-short',
      }).success,
    ).toBe(false);

    expect(
      logoutRequestSchema.safeParse({
        refreshToken: 'valid-opaque-token-123456',
      }).success,
    ).toBe(true);

    expect(
      deleteAccountRequestSchema.safeParse({
        password: 'CorrectHorseBattery99!',
      }).success,
    ).toBe(true);
    expect(
      deleteAccountRequestSchema.safeParse({
        password: '',
      }).success,
    ).toBe(false);
  });
});
