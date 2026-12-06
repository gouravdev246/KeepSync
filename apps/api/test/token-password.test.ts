import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { PasswordService } from '../src/services/password.service.js';
import { TokenService } from '../src/services/token.service.js';

describe('PasswordService (Argon2id)', () => {
  it('hashes with Argon2id and verifies matching/non-matching passwords', async () => {
    const passwordService = new PasswordService(19_456);
    const hash = await passwordService.hash('MyStrongPassphrase2026!');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(passwordService.verify(hash, 'MyStrongPassphrase2026!')).resolves.toBe(true);
    await expect(passwordService.verify(hash, 'WrongPassphrase2026!')).resolves.toBe(false);
    await expect(passwordService.verify('not-a-valid-hash', 'anything')).resolves.toBe(false);
  });
});

describe('TokenService', () => {
  const accessSecret = 'unit-test-access-secret-with-32-plus-characters';
  const refreshSecret = 'unit-test-refresh-secret-with-32-plus-characters';

  it('signs and verifies access tokens and rejects tampered or expired tokens', () => {
    const tokenService = new TokenService({
      accessSecret,
      refreshSecret,
      accessTtlSeconds: 900,
    });

    const signed = tokenService.signAccessToken('user-123', ['sharer', 'viewer']);
    const verified = tokenService.verifyAccessToken(signed.accessToken);
    expect(verified.userId).toBe('user-123');
    expect(verified.roles).toEqual(['sharer', 'viewer']);
    expect(verified.tokenId).toBe(signed.tokenId);

    // Tampered token signature
    const parts = signed.accessToken.split('.');
    const tampered = `${parts[0]}.${parts[1]}.invalid-signature`;
    expect(() => tokenService.verifyAccessToken(tampered)).toThrow(/Invalid or expired/i);

    // Expired token
    const expired = jwt.sign({ roles: ['sharer'], tokenType: 'access' }, accessSecret, {
      algorithm: 'HS256',
      issuer: 'togethertrack-api',
      audience: 'togethertrack-clients',
      subject: 'user-123',
      jwtid: 'jti-expired',
      expiresIn: -10,
    });
    expect(() => tokenService.verifyAccessToken(expired)).toThrow(/Invalid or expired/i);
  });

  it('generates opaque refresh tokens and hashes them deterministically with HMAC-SHA256', () => {
    const tokenService = new TokenService({
      accessSecret,
      refreshSecret,
      accessTtlSeconds: 900,
    });

    const tokenA = tokenService.generateOpaqueRefreshToken();
    const tokenB = tokenService.generateOpaqueRefreshToken();

    expect(tokenA).not.toBe(tokenB);
    expect(tokenA.length).toBeGreaterThanOrEqual(48);
    expect(tokenService.hashRefreshToken(tokenA)).toBe(tokenService.hashRefreshToken(tokenA));
    expect(tokenService.hashRefreshToken(tokenA)).not.toBe(tokenA);
  });
});
