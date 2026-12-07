import { Writable } from 'node:stream';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppConfig } from '../src/config/env.js';
import { connectToDatabase, disconnectFromDatabase } from '../src/db/connection.js';
import { createLogger } from '../src/lib/logger.js';
import { RefreshTokenModel } from '../src/models/refreshToken.model.js';
import { UserModel } from '../src/models/user.model.js';

function createTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    host: '127.0.0.1',
    logLevel: 'info',
    trustProxy: false,
    corsAllowedOrigins: ['http://localhost:3000'],
    mongodbUri: 'mongodb://127.0.0.1:27017/unused',
    jwtAccessSecret: 'integration-test-access-secret-min-32-chars-1234',
    jwtRefreshSecret: 'integration-test-refresh-secret-min-32-chars-5678',
    jwtAccessTtlSeconds: 900,
    jwtRefreshTtlSeconds: 3600,
    rateLimitWindowMs: 60_000,
    rateLimitMaxRequests: 200,
    authRateLimitMaxRequests: 50,
    argon2MemoryCost: 19_456,
    ...overrides,
  };
}

describe('API Foundation Integration (MongoMemoryServer + Supertest)', () => {
  let mongod: MongoMemoryServer | undefined;
  let capturedLogs: string[];
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await connectToDatabase(uri);
    await Promise.all([UserModel.createIndexes(), RefreshTokenModel.createIndexes()]);
  });

  afterAll(async () => {
    await disconnectFromDatabase();
    await mongod?.stop();
  });

  beforeEach(async () => {
    await Promise.all([UserModel.deleteMany({}), RefreshTokenModel.deleteMany({})]);
    capturedLogs = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        capturedLogs.push(chunk.toString());
        callback();
      },
    });
    const logger = createLogger({ level: 'info', destination: memoryStream });
    app = createApp({
      config: createTestConfig(),
      logger,
    });
  });

  it('serves health check with standard envelope, requestId, and Helmet headers', async () => {
    const res = await request(app).get('/api/v1/health').set('X-Request-Id', 'req-custom-001');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('req-custom-001');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body).toMatchObject({
      data: {
        status: 'ok',
        service: 'togethertrack-api',
        checks: { database: 'connected' },
      },
      error: null,
      requestId: 'req-custom-001',
    });
  });

  it('returns 503 degraded health when database checker reports disconnected', async () => {
    const degradedApp = createApp({
      config: createTestConfig({ logLevel: 'silent' }),
      databaseHealthChecker: () => 'disconnected',
    });

    const res = await request(degradedApp).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.data.status).toBe('degraded');
    expect(res.body.data.checks.database).toBe('disconnected');
  });

  it('returns consistent 404 and malformed JSON 400 error envelopes', async () => {
    const notFound = await request(app).get('/api/v1/nonexistent');
    expect(notFound.status).toBe(404);
    expect(notFound.body).toMatchObject({
      data: null,
      error: { code: 'NOT_FOUND' },
    });
    expect(typeof notFound.body.requestId).toBe('string');

    const badJson = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(badJson.status).toBe(400);
    expect(badJson.body).toMatchObject({
      data: null,
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('registers, rejects duplicate emails, logs in, and enforces auth on /me', async () => {
    const password = 'VerySecurePassphrase2026!';
    const registerRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'Alice.Owner@Example.com',
        password,
        roles: ['sharer'],
      });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.error).toBeNull();
    expect(registerRes.body.data.user.email).toBe('alice.owner@example.com');
    expect(registerRes.body.data.user.roles).toEqual(['sharer']);
    expect(registerRes.body.data.user.passwordHash).toBeUndefined();
    expect(registerRes.body.data.tokens.tokenType).toBe('Bearer');

    const duplicateRes = await request(app).post('/api/v1/auth/register').send({
      email: 'alice.owner@example.com',
      password,
    });
    expect(duplicateRes.status).toBe(409);
    expect(duplicateRes.body.error.code).toBe('CONFLICT');

    // Login with wrong password vs unknown email yield identical generic 401
    const wrongPasswordRes = await request(app).post('/api/v1/auth/login').send({
      email: 'alice.owner@example.com',
      password: 'WrongPassword123456',
    });
    const unknownUserRes = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@example.com',
      password: 'WrongPassword123456',
    });
    expect(wrongPasswordRes.status).toBe(401);
    expect(unknownUserRes.status).toBe(401);
    expect(wrongPasswordRes.body.error.message).toBe(unknownUserRes.body.error.message);

    // Login succeeds
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'ALICE.OWNER@example.com',
      password,
    });
    expect(loginRes.status).toBe(200);
    const { accessToken, refreshToken } = loginRes.body.data.tokens;

    // Unauthenticated /me fails
    const unauthMe = await request(app).get('/api/v1/auth/me');
    expect(unauthMe.status).toBe(401);

    // Tampered token fails
    const badMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer tampered.jwt.token');
    expect(badMe.status).toBe(401);

    // Authenticated /me derives user solely from verified JWT, ignoring query userId
    const meRes = await request(app)
      .get('/api/v1/auth/me?userId=000000000000000000000000')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('alice.owner@example.com');

    // Never log passwords, password hashes, or tokens
    const allLogText = capturedLogs.join('\n');
    expect(allLogText).not.toContain(password);
    expect(allLogText).not.toContain(accessToken);
    expect(allLogText).not.toContain(refreshToken);
    expect(allLogText).not.toContain('$argon2id$');
  });

  it('rotates refresh tokens, detects token reuse across family, and revokes on logout', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'viewer@example.com',
      password: 'ViewerStrongPassword2026!',
    });
    expect(reg.status).toBe(201);

    const token1 = reg.body.data.tokens.refreshToken as string;

    // Rotate token1 -> token2
    const refresh1 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: token1 });
    expect(refresh1.status).toBe(200);
    const token2 = refresh1.body.data.tokens.refreshToken as string;
    expect(token2).not.toBe(token1);

    // Replay old token1 -> triggers family revocation!
    const replay = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: token1 });
    expect(replay.status).toBe(401);

    // Even token2 (from the compromised family) must now be rejected
    const useToken2AfterCompromise = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: token2 });
    expect(useToken2AfterCompromise.status).toBe(401);

    // Start fresh session, test concurrent refresh race + logout
    const login = await request(app).post('/api/v1/auth/login').send({
      email: 'viewer@example.com',
      password: 'ViewerStrongPassword2026!',
    });
    expect(login.status).toBe(200);
    const raceToken = login.body.data.tokens.refreshToken as string;

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: raceToken }),
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: raceToken }),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    // Logout using an active session revokes its refresh family
    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: 'viewer@example.com',
      password: 'ViewerStrongPassword2026!',
    });
    const activeToken = login2.body.data.tokens.refreshToken as string;

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: activeToken });
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.data).toEqual({ loggedOut: true });

    const refreshAfterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: activeToken });
    expect(refreshAfterLogout.status).toBe(401);
  });

  it('enforces CORS allowlist and auth endpoint rate limits', async () => {
    const strictApp = createApp({
      config: createTestConfig({
        logLevel: 'silent',
        corsAllowedOrigins: ['https://allowed.example.com'],
        authRateLimitMaxRequests: 2,
      }),
    });

    const allowedCors = await request(strictApp)
      .get('/api/v1/health')
      .set('Origin', 'https://allowed.example.com');
    expect(allowedCors.status).toBe(200);
    expect(allowedCors.headers['access-control-allow-origin']).toBe('https://allowed.example.com');

    const blockedCors = await request(strictApp)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(blockedCors.status).toBe(403);
    expect(blockedCors.body.error.code).toBe('FORBIDDEN');

    const firstAttempt = await request(strictApp).post('/api/v1/auth/login').send({
      email: 'missing@example.com',
      password: 'Password123456',
    });
    expect(firstAttempt.status).toBe(401);

    const secondAttempt = await request(strictApp).post('/api/v1/auth/login').send({
      email: 'missing@example.com',
      password: 'Password123456',
    });
    expect(secondAttempt.status).toBe(401);

    const thirdAttempt = await request(strictApp).post('/api/v1/auth/login').send({
      email: 'missing@example.com',
      password: 'Password123456',
    });
    expect(thirdAttempt.status).toBe(429);
    expect(thirdAttempt.body).toMatchObject({
      data: null,
      error: { code: 'RATE_LIMITED' },
    });
  });
});
