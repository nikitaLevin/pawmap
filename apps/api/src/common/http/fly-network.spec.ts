import { describe, expect, it } from 'vitest';

import { isFlyPrivateAddress } from './fly-network.js';

describe('isFlyPrivateAddress', () => {
  it('accepts an address on Fly’s private network', () => {
    expect(isFlyPrivateAddress('fdaa:0:1:a7b:1::2')).toBe(true);
  });

  it('rejects public, IPv4 and neighbouring private addresses', () => {
    expect(isFlyPrivateAddress('2001:db8::1')).toBe(false);
    expect(isFlyPrivateAddress('172.16.0.2')).toBe(false);
    expect(isFlyPrivateAddress('fdab::1')).toBe(false);
  });

  it('rejects text that is not an address', () => {
    expect(isFlyPrivateAddress('fdaa::1\nx')).toBe(false);
  });
});
