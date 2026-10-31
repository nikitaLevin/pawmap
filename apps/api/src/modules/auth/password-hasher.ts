import { Injectable, type OnModuleInit } from '@nestjs/common';
import { hash, type Options, verify } from '@node-rs/argon2';

/** Injection token for {@link PasswordHasher}. */
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /**
   * `storedHash` is `null` for an unknown account: the check still costs the same as a real
   * one, so response time does not reveal whether an email is registered.
   */
  verify(storedHash: string | null, password: string): Promise<boolean>;
}

/**
 * argon2id (the library default) with OWASP's minimum parameters: 19 MiB, 2 passes, 1 lane.
 * About 20–40 ms per hash, which fits the 256 MB API machine.
 */
const ARGON2_OPTIONS: Options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

@Injectable()
export class Argon2PasswordHasher implements PasswordHasher, OnModuleInit {
  private dummyHash: Promise<string> | undefined;

  /** Prepares the dummy hash at boot, so the first unknown-email login is not slower. */
  async onModuleInit(): Promise<void> {
    await this.dummy();
  }

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  async verify(storedHash: string | null, password: string): Promise<boolean> {
    if (storedHash === null) {
      await this.check(await this.dummy(), password);
      return false;
    }
    return this.check(storedHash, password);
  }

  private async check(storedHash: string, password: string): Promise<boolean> {
    try {
      return await verify(storedHash, password);
    } catch {
      // A malformed stored hash can never match; treat it like a wrong password.
      return false;
    }
  }

  private dummy(): Promise<string> {
    this.dummyHash ??= this.hash('dummy password for unknown accounts').catch((error: unknown) => {
      // Never cache a failure; the next call tries again.
      this.dummyHash = undefined;
      throw error;
    });
    return this.dummyHash;
  }
}
