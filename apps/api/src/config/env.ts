import { createHmac } from 'node:crypto';
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().trim().min(1).default('0.0.0.0'),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  MONGODB_URI: z.string().trim().min(1, { error: 'MONGODB_URI is required.' }),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, { error: 'JWT_ACCESS_SECRET must be at least 32 characters.' }),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, { error: 'JWT_REFRESH_SECRET must be at least 32 characters.' }),
  PAIRING_CODE_SECRET: z
    .string()
    .min(32, { error: 'PAIRING_CODE_SECRET must be at least 32 characters.' })
    .optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().min(300).max(7_776_000).default(2_592_000),
  PAIRING_CODE_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  DEFAULT_USAGE_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  DEFAULT_LOCATION_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  MAX_VIEWERS_PER_DEVICE: z.coerce.number().int().min(1).max(20).default(5),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(100),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(20),
  ARGON2_MEMORY_COST: z.coerce.number().int().min(19_456).max(262_144).default(65_536),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  host: string;
  logLevel: (typeof LOG_LEVELS)[number];
  trustProxy: boolean;
  corsAllowedOrigins: readonly string[];
  mongodbUri: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  pairingCodeSecret: string;
  jwtAccessTtlSeconds: number;
  jwtRefreshTtlSeconds: number;
  pairingCodeTtlSeconds: number;
  defaultUsageRetentionDays: number;
  defaultLocationRetentionDays?: number;
  maxViewersPerDevice: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  authRateLimitMaxRequests: number;
  argon2MemoryCost: number;
}

function parseAllowedOrigins(rawOrigins: string, nodeEnv: AppConfig['nodeEnv']): string[] {
  const entries = rawOrigins
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) {
    throw new Error('CORS_ALLOWED_ORIGINS must contain at least one explicit origin.');
  }

  return entries.map((entry) => {
    if (entry === '*') {
      throw new Error('Wildcard "*" is not allowed in CORS_ALLOWED_ORIGINS.');
    }

    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error(`Invalid origin URL in CORS_ALLOWED_ORIGINS: ${entry}`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported CORS origin protocol: ${parsed.protocol}`);
    }

    if (nodeEnv === 'production' && parsed.protocol !== 'https:') {
      throw new Error('Production CORS_ALLOWED_ORIGINS entries must use https://.');
    }

    return parsed.origin;
  });
}

export function loadEnvConfig(rawEnv: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = rawEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${issues}`);
  }

  const data = parsed.data;

  if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct.');
  }

  if (data.NODE_ENV === 'production') {
    if (
      data.JWT_ACCESS_SECRET.includes('replace-with') ||
      data.JWT_REFRESH_SECRET.includes('replace-with') ||
      (data.PAIRING_CODE_SECRET?.includes('replace-with') ?? false)
    ) {
      throw new Error('Production JWT and pairing secrets cannot use placeholder values.');
    }
  }

  const corsAllowedOrigins = parseAllowedOrigins(data.CORS_ALLOWED_ORIGINS, data.NODE_ENV);
  const pairingCodeSecret =
    data.PAIRING_CODE_SECRET ??
    createHmac('sha256', data.JWT_REFRESH_SECRET)
      .update('togethertrack-pairing-code')
      .digest('hex');

  return {
    nodeEnv: data.NODE_ENV,
    port: data.API_PORT,
    host: data.API_HOST,
    logLevel: data.LOG_LEVEL,
    trustProxy: data.TRUST_PROXY,
    corsAllowedOrigins,
    mongodbUri: data.MONGODB_URI,
    jwtAccessSecret: data.JWT_ACCESS_SECRET,
    jwtRefreshSecret: data.JWT_REFRESH_SECRET,
    pairingCodeSecret,
    jwtAccessTtlSeconds: data.JWT_ACCESS_TTL_SECONDS,
    jwtRefreshTtlSeconds: data.JWT_REFRESH_TTL_SECONDS,
    pairingCodeTtlSeconds: data.PAIRING_CODE_TTL_SECONDS,
    defaultUsageRetentionDays: data.DEFAULT_USAGE_RETENTION_DAYS,
    defaultLocationRetentionDays: data.DEFAULT_LOCATION_RETENTION_DAYS,
    maxViewersPerDevice: data.MAX_VIEWERS_PER_DEVICE,
    rateLimitWindowMs: data.RATE_LIMIT_WINDOW_MS,
    rateLimitMaxRequests: data.RATE_LIMIT_MAX_REQUESTS,
    authRateLimitMaxRequests: data.AUTH_RATE_LIMIT_MAX_REQUESTS,
    argon2MemoryCost: data.ARGON2_MEMORY_COST,
  };
}
