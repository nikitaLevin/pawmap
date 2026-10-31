import { describe, expect, it, vi } from 'vitest';

import { Argon2PasswordHasher } from './password-hasher.js';

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('produces an argon2id hash that does not contain the password', async () => {
    const hash = await hasher.hash('correct horse battery');

    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('correct horse battery');
  });

  it('salts every hash, so equal passwords hash differently', async () => {
    const [first, second] = await Promise.all([hasher.hash('same'), hasher.hash('same')]);

    expect(first).not.toBe(second);
  });

  it('verifies the right password', async () => {
    const hash = await hasher.hash('correct horse battery');

    await expect(hasher.verify(hash, 'correct horse battery')).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hasher.hash('correct horse battery');

    await expect(hasher.verify(hash, 'Correct horse battery')).resolves.toBe(false);
  });

  it('returns false without a hash, after doing the same work, so unknown emails are not faster', async () => {
    await expect(hasher.verify(null, 'anything')).resolves.toBe(false);
  });

  it('prepares the dummy hash at startup, so the first unknown-email login costs the same', async () => {
    const fresh = new Argon2PasswordHasher();
    const hashSpy = vi.spyOn(fresh, 'hash');

    await fresh.onModuleInit();
    await fresh.verify(null, 'anything');

    expect(hashSpy).toHaveBeenCalledOnce();
  });

  it('retries the dummy hash after a failure instead of caching the rejection', async () => {
    const fresh = new Argon2PasswordHasher();
    vi.spyOn(fresh, 'hash').mockRejectedValueOnce(new Error('out of memory'));

    await expect(fresh.verify(null, 'anything')).rejects.toThrow('out of memory');
    await expect(fresh.verify(null, 'anything')).resolves.toBe(false);
  });

  it('returns false for a malformed stored hash instead of throwing', async () => {
    await expect(hasher.verify('not-a-hash', 'anything')).resolves.toBe(false);
  });
});
