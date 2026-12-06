import pino, { type DestinationStream, type Logger } from 'pino';

export const REDACTED_LOG_PATHS = [
  'email',
  'password',
  'passwordHash',
  'accessToken',
  'refreshToken',
  'token',
  'tokenHash',
  'code',
  'codeHash',
  'pairingCode',
  'qrPayload',
  'authorization',
  'cookie',
  'latitude',
  'longitude',
  'accuracyMeters',
  'totalForegroundMinutes',
  'apps',
  'points',
  'summaries',
  'usageDaily',
  'locationHistory',
  '*.email',
  '*.password',
  '*.passwordHash',
  '*.accessToken',
  '*.refreshToken',
  '*.token',
  '*.tokenHash',
  '*.code',
  '*.codeHash',
  '*.pairingCode',
  '*.qrPayload',
  '*.authorization',
  '*.cookie',
  '*.latitude',
  '*.longitude',
  '*.accuracyMeters',
  '*.totalForegroundMinutes',
  '*.apps',
  '*.points',
  '*.summaries',
  '*.usageDaily',
  '*.locationHistory',
  '*.*.latitude',
  '*.*.longitude',
  '*.*.accuracyMeters',
  '*.*.apps',
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export interface LoggerOptions {
  level: string;
  service?: string;
  destination?: DestinationStream;
}

export function createLogger(options: LoggerOptions): Logger {
  const baseOptions: pino.LoggerOptions = {
    level: options.level,
    base: {
      service: options.service ?? 'togethertrack-api',
    },
    redact: {
      paths: REDACTED_LOG_PATHS,
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  };

  return options.destination ? pino(baseOptions, options.destination) : pino(baseOptions);
}
