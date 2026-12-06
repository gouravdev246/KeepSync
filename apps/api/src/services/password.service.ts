import argon2 from 'argon2';

export class PasswordService {
  private readonly memoryCost: number;
  private dummyHashPromise: Promise<string> | null = null;

  constructor(memoryCost = 65_536) {
    this.memoryCost = memoryCost;
  }

  async hash(plainPassword: string): Promise<string> {
    return argon2.hash(plainPassword, {
      type: argon2.argon2id,
      memoryCost: this.memoryCost,
      timeCost: 3,
      parallelism: 1,
    });
  }

  async verify(hash: string, plainPassword: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plainPassword);
    } catch {
      return false;
    }
  }

  /**
   * Executes a dummy Argon2id verification when a login email does not exist,
   * reducing timing discrepancies between unknown emails and wrong passwords.
   */
  async verifyDummy(plainPassword: string): Promise<void> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = this.hash('togethertrack-dummy-timing-baseline-secret');
    }
    const dummyHash = await this.dummyHashPromise;
    await this.verify(dummyHash, plainPassword);
  }
}
