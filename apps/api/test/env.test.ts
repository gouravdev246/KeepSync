import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../src/config/env.js';

const BASE_TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  API_PORT: '4100',
  API_HOST: '127.0.0.1',
  LOG_LEVEL: 'silent',
  CORS_ALLOWED_ORIGINS: 'http://localhost:3000, https://dashboard.example.com',
  MONGODB_URI: 'mongodb://localhost:27017/togethertrack_test',
  JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-chars-alpha',
  JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-chars-beta',
};

describe('loadEnvConfig', () => {
  it('parses valid config and normalizes CORS origins', () => {
    const config = loadEnvConfig(BASE_TEST_ENV);
    expect(config.port).toBe(4100);
    expect(config.corsAllowedOrigins).toEqual([
      'http://localhost:3000',
      'https://dashboard.example.com',
    ]);
    expect(config.jwtAccessTtlSeconds).toBe(900);
    expect(config.argon2MemoryCost).toBe(65_536);
  });

  it('rejects identical access and refresh secrets', () => {
    expect(() =>
      loadEnvConfig({
        ...BASE_TEST_ENV,
        JWT_REFRESH_SECRET: BASE_TEST_ENV.JWT_ACCESS_SECRET,
      }),
    ).toThrow(/distinct/i);
  });

  it('rejects wildcard CORS origin', () => {
    expect(() =>
      loadEnvConfig({
        ...BASE_TEST_ENV,
        CORS_ALLOWED_ORIGINS: '*',
      }),
    ).toThrow(/Wildcard/i);
  });

  it('enforces https CORS and non-placeholder secrets in production', () => {
    expect(() =>
      loadEnvConfig({
        ...BASE_TEST_ENV,
        NODE_ENV: 'production',
        CORS_ALLOWED_ORIGINS: 'http://dashboard.example.com',
      }),
    ).toThrow(/https/i);

    expect(() =>
      loadEnvConfig({
        ...BASE_TEST_ENV,
        NODE_ENV: 'production',
        CORS_ALLOWED_ORIGINS: 'https://dashboard.example.com',
        JWT_ACCESS_SECRET: 'replace-with-64-char-random-hex-access-secret-for-local-dev-only',
      }),
    ).toThrow(/placeholder/i);

    expect(() =>
      loadEnvConfig({
        ...BASE_TEST_ENV,
        NODE_ENV: 'production',
        CORS_ALLOWED_ORIGINS: 'https://dashboard.example.com',
        PAIRING_CODE_SECRET: 'replace-with-64-char-random-hex-pairing-secret-for-local-dev-only',
      }),
    ).toThrow(/placeholder/i);
  });
});
