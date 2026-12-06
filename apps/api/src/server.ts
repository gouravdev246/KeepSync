import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { loadEnvConfig } from './config/env.js';
import { connectToDatabase, disconnectFromDatabase } from './db/connection.js';
import { createLogger } from './lib/logger.js';
import { ConsentEventModel } from './models/consentEvent.model.js';
import { DeviceModel } from './models/device.model.js';
import { DeviceShareModel } from './models/deviceShare.model.js';
import { LocationPointModel } from './models/locationPoint.model.js';
import { PairingCodeModel } from './models/pairingCode.model.js';
import { RefreshTokenModel } from './models/refreshToken.model.js';
import { UsageDailyModel } from './models/usageDaily.model.js';
import { UserModel } from './models/user.model.js';
import { LocationPointRepository } from './repositories/locationPoint.repository.js';
import { PairingCodeRepository } from './repositories/pairingCode.repository.js';
import { RefreshTokenRepository } from './repositories/refreshToken.repository.js';
import { UsageDailyRepository } from './repositories/usageDaily.repository.js';
import { RetentionCleanupService } from './services/retention.service.js';

const RETENTION_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

async function startServer(): Promise<void> {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }

  const config = loadEnvConfig();
  const logger = createLogger({ level: config.logLevel });

  await connectToDatabase(config.mongodbUri);
  await Promise.all([
    UserModel.createIndexes(),
    RefreshTokenModel.createIndexes(),
    DeviceModel.createIndexes(),
    PairingCodeModel.createIndexes(),
    DeviceShareModel.createIndexes(),
    ConsentEventModel.createIndexes(),
    UsageDailyModel.createIndexes(),
    LocationPointModel.createIndexes(),
  ]);
  logger.info('Connected to MongoDB and verified database indexes');

  const retentionCleanup = new RetentionCleanupService({
    usageDailyRepository: new UsageDailyRepository(),
    locationPointRepository: new LocationPointRepository(),
    pairingCodeRepository: new PairingCodeRepository(),
    refreshTokenRepository: new RefreshTokenRepository(),
  });
  const initialCleanup = await retentionCleanup.runCleanup();
  logger.info(initialCleanup, 'Completed initial retention cleanup sweep');

  const cleanupTimer = setInterval(() => {
    void retentionCleanup
      .runCleanup()
      .then((counts) => {
        logger.info(counts, 'Completed scheduled retention cleanup sweep');
      })
      .catch((err: unknown) => {
        logger.error(
          { errorName: err instanceof Error ? err.name : 'UnknownError' },
          'Scheduled retention cleanup failed',
        );
      });
  }, RETENTION_CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const app = createApp({ config, logger });
  const server = app.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port, env: config.nodeEnv }, 'API server ready');
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down API server');
    clearInterval(cleanupTimer);
    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ errorName: closeErr.name }, 'Error closing HTTP server');
      }
      await disconnectFromDatabase();
      process.exit(closeErr ? 1 : 0);
    });
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

startServer().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Fatal startup failure';
  console.error(message);
  process.exit(1);
});
