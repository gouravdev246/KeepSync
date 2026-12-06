import express, { type Express } from 'express';
import type { Logger } from 'pino';
import type { AppConfig } from './config/env.js';
import { AuthController } from './controllers/auth.controller.js';
import { DeviceController } from './controllers/device.controller.js';
import { HealthController, type DatabaseHealthChecker } from './controllers/health.controller.js';
import { LocationController } from './controllers/location.controller.js';
import { PairingController } from './controllers/pairing.controller.js';
import { PrivacyController } from './controllers/privacy.controller.js';
import { UsageController } from './controllers/usage.controller.js';
import { RETENTION_DEFAULTS } from '@togethertrack/shared-types';
import { getDatabaseStatus } from './db/connection.js';
import { createLogger } from './lib/logger.js';
import { createAuthenticateMiddleware } from './middleware/authenticate.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { createRequestLoggerMiddleware } from './middleware/requestLogger.js';
import {
  createCorsMiddleware,
  createHelmetMiddleware,
  createRateLimiters,
} from './middleware/security.js';
import { ConsentEventRepository } from './repositories/consentEvent.repository.js';
import { DeviceRepository } from './repositories/device.repository.js';
import { DeviceShareRepository } from './repositories/deviceShare.repository.js';
import { LocationPointRepository } from './repositories/locationPoint.repository.js';
import { PairingCodeRepository } from './repositories/pairingCode.repository.js';
import { RefreshTokenRepository } from './repositories/refreshToken.repository.js';
import { UsageDailyRepository } from './repositories/usageDaily.repository.js';
import { UserRepository } from './repositories/user.repository.js';
import { createAccountRouter } from './routes/account.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createDeviceRouter } from './routes/device.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createPairingRouter } from './routes/pairing.routes.js';
import { AuthService } from './services/auth.service.js';
import { DeviceService } from './services/device.service.js';
import { DeviceAuthorizationService } from './services/deviceAuth.service.js';
import { LocationService } from './services/location.service.js';
import { PairingService } from './services/pairing.service.js';
import { PasswordService } from './services/password.service.js';
import { PrivacyService } from './services/privacy.service.js';
import { TokenService } from './services/token.service.js';
import { UsageService } from './services/usage.service.js';

export interface CreateAppOptions {
  config: AppConfig;
  logger?: Logger;
  databaseHealthChecker?: DatabaseHealthChecker;
  userRepository?: UserRepository;
  refreshTokenRepository?: RefreshTokenRepository;
  deviceRepository?: DeviceRepository;
  pairingCodeRepository?: PairingCodeRepository;
  deviceShareRepository?: DeviceShareRepository;
  consentEventRepository?: ConsentEventRepository;
  usageDailyRepository?: UsageDailyRepository;
  locationPointRepository?: LocationPointRepository;
}

export function createApp(options: CreateAppOptions): Express {
  const { config } = options;
  const logger = options.logger ?? createLogger({ level: config.logLevel });
  const checkDatabase = options.databaseHealthChecker ?? getDatabaseStatus;

  const userRepository = options.userRepository ?? new UserRepository();
  const refreshTokenRepository = options.refreshTokenRepository ?? new RefreshTokenRepository();
  const deviceRepository = options.deviceRepository ?? new DeviceRepository();
  const pairingCodeRepository = options.pairingCodeRepository ?? new PairingCodeRepository();
  const deviceShareRepository = options.deviceShareRepository ?? new DeviceShareRepository();
  const consentEventRepository = options.consentEventRepository ?? new ConsentEventRepository();
  const usageDailyRepository = options.usageDailyRepository ?? new UsageDailyRepository();
  const locationPointRepository = options.locationPointRepository ?? new LocationPointRepository();

  const passwordService = new PasswordService(config.argon2MemoryCost);
  const tokenService = new TokenService({
    accessSecret: config.jwtAccessSecret,
    refreshSecret: config.jwtRefreshSecret,
    accessTtlSeconds: config.jwtAccessTtlSeconds,
  });

  const authService = new AuthService({
    userRepository,
    refreshTokenRepository,
    passwordService,
    tokenService,
    refreshTtlSeconds: config.jwtRefreshTtlSeconds,
  });

  const deviceAuthService = new DeviceAuthorizationService(deviceRepository, deviceShareRepository);
  const defaultUsageRetentionDays =
    config.defaultUsageRetentionDays ?? RETENTION_DEFAULTS.usageDays;
  const defaultLocationRetentionDays =
    config.defaultLocationRetentionDays ?? RETENTION_DEFAULTS.locationDays;

  const deviceService = new DeviceService({
    deviceRepository,
    deviceShareRepository,
    pairingCodeRepository,
    consentEventRepository,
    deviceAuthService,
    usageDailyRepository,
    locationPointRepository,
    defaultUsageRetentionDays,
    defaultLocationRetentionDays,
  });
  const pairingService = new PairingService({
    deviceRepository,
    pairingCodeRepository,
    deviceShareRepository,
    consentEventRepository,
    deviceAuthService,
    pairingCodeSecret: config.pairingCodeSecret,
    pairingCodeTtlSeconds: config.pairingCodeTtlSeconds,
    maxViewersPerDevice: config.maxViewersPerDevice,
  });
  const usageService = new UsageService({
    usageDailyRepository,
    deviceRepository,
    deviceAuthService,
    usageRetentionDays: defaultUsageRetentionDays,
  });
  const locationService = new LocationService({
    locationPointRepository,
    deviceRepository,
    deviceAuthService,
    locationRetentionDays: defaultLocationRetentionDays,
    consentEventRepository,
  });
  const privacyService = new PrivacyService({
    userRepository,
    refreshTokenRepository,
    deviceRepository,
    deviceShareRepository,
    pairingCodeRepository,
    consentEventRepository,
    usageDailyRepository,
    locationPointRepository,
    deviceAuthService,
    passwordService,
    defaultUsageRetentionDays,
    defaultLocationRetentionDays,
  });

  const healthController = new HealthController(checkDatabase);
  const authController = new AuthController(authService);
  const deviceController = new DeviceController(deviceService);
  const pairingController = new PairingController(pairingService);
  const usageController = new UsageController(usageService);
  const locationController = new LocationController(locationService);
  const privacyController = new PrivacyController(privacyService);

  const authenticate = createAuthenticateMiddleware(tokenService, userRepository);
  const rateLimiters = createRateLimiters(config);

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(requestIdMiddleware);
  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(config.corsAllowedOrigins));
  app.use(createRequestLoggerMiddleware(logger));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1', rateLimiters.general);
  app.use('/api/v1/health', createHealthRouter(healthController));
  app.use(
    '/api/v1/auth',
    createAuthRouter(authController, {
      authenticate,
      authRateLimiter: rateLimiters.auth,
    }),
  );
  app.use(
    '/api/v1/devices',
    createDeviceRouter(
      deviceController,
      pairingController,
      usageController,
      locationController,
      privacyController,
      {
        authenticate,
        pairingRateLimiter: rateLimiters.auth,
      },
    ),
  );
  app.use(
    '/api/v1/pairing',
    createPairingRouter(pairingController, {
      authenticate,
      pairingRateLimiter: rateLimiters.auth,
    }),
  );
  app.use(
    '/api/v1/account',
    createAccountRouter(privacyController, {
      authenticate,
      sensitiveRateLimiter: rateLimiters.auth,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
