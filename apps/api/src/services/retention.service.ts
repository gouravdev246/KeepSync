import type { LocationPointRepository } from '../repositories/locationPoint.repository.js';
import type { PairingCodeRepository } from '../repositories/pairingCode.repository.js';
import type { RefreshTokenRepository } from '../repositories/refreshToken.repository.js';
import type { UsageDailyRepository } from '../repositories/usageDaily.repository.js';

export interface RetentionCleanupDependencies {
  usageDailyRepository: UsageDailyRepository;
  locationPointRepository: LocationPointRepository;
  pairingCodeRepository: PairingCodeRepository;
  refreshTokenRepository: RefreshTokenRepository;
}

export interface RetentionCleanupResult {
  deletedUsageCount: number;
  deletedLocationCount: number;
  deletedPairingCodesCount: number;
  deletedRefreshTokensCount: number;
}

/**
 * Deterministic cleanup job complementing MongoDB TTL indexes so expired records
 * are purged predictably and retention behavior is testable without waiting for TTL sweeps.
 */
export class RetentionCleanupService {
  private readonly usageDailyRepository: UsageDailyRepository;
  private readonly locationPointRepository: LocationPointRepository;
  private readonly pairingCodeRepository: PairingCodeRepository;
  private readonly refreshTokenRepository: RefreshTokenRepository;

  constructor(deps: RetentionCleanupDependencies) {
    this.usageDailyRepository = deps.usageDailyRepository;
    this.locationPointRepository = deps.locationPointRepository;
    this.pairingCodeRepository = deps.pairingCodeRepository;
    this.refreshTokenRepository = deps.refreshTokenRepository;
  }

  async runCleanup(now: Date = new Date()): Promise<RetentionCleanupResult> {
    const [
      deletedUsageCount,
      deletedLocationCount,
      deletedPairingCodesCount,
      deletedRefreshTokensCount,
    ] = await Promise.all([
      this.usageDailyRepository.deleteExpired(now),
      this.locationPointRepository.deleteExpired(now),
      this.pairingCodeRepository.deleteExpired(now),
      this.refreshTokenRepository.deleteExpired(now),
    ]);

    return {
      deletedUsageCount,
      deletedLocationCount,
      deletedPairingCodesCount,
      deletedRefreshTokensCount,
    };
  }
}
