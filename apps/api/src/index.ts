export { createApp, type CreateAppOptions } from './app.js';
export { loadEnvConfig, type AppConfig } from './config/env.js';
export {
  API_SERVICE_NAME,
  API_SERVICE_VERSION,
  getServiceManifest,
} from './controllers/health.controller.js';
export { connectToDatabase, disconnectFromDatabase, getDatabaseStatus } from './db/connection.js';
export { createLogger, REDACTED_LOG_PATHS } from './lib/logger.js';
export {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PairingCodeExpiredError,
  PairingCodeInvalidError,
  PairingCodeUsedError,
  PermissionScopeRequiredError,
  RateLimitedError,
  UnauthorizedError,
  ValidationError,
} from './lib/errors.js';
export { PasswordService } from './services/password.service.js';
export { TokenService } from './services/token.service.js';
export { AuthService } from './services/auth.service.js';
export { DeviceAuthorizationService } from './services/deviceAuth.service.js';
export { DeviceService } from './services/device.service.js';
export { PairingService } from './services/pairing.service.js';
export { PrivacyService } from './services/privacy.service.js';
export {
  RetentionCleanupService,
  type RetentionCleanupResult,
} from './services/retention.service.js';
