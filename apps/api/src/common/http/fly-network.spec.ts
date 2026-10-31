import { describe, expect, it } from 'vitest';

import { isFlyPrivateAddress, isInternalAddress } from './fly-network.js';

describe('isFlyPrivateAddress', () => {
  it('accepts an address on Fly’s private network', () => {
    expect(isFlyPrivateAddress('fdaa:e5:6bf0:a7b:263:c304:1ab6:2')).toBe(true);
  });

  it('rejects public, IPv4 and neighbouring private addresses', () => {
    expect(isFlyPrivateAddress('2001:db8::1')).toBe(false);
    expect(isFlyPrivateAddress('172.16.13.98')).toBe(false);
    expect(isFlyPrivateAddress('fdab::1')).toBe(false);
  });

  it('rejects text that is not an address', () => {
    expect(isFlyPrivateAddress('fdaa::1\nx')).toBe(false);
  });
});

describe('isInternalAddress', () => {
  it.each(['10.0.0.1', '100.64.0.1', '172.31.255.255', '192.168.0.1', '127.0.0.1', '169.254.1.1'])(
    'treats IPv4 %s as internal',
    (address) => {
      expect(isInternalAddress(address)).toBe(true);
    },
  );

  it.each(['::1', 'fdaa:0:1::2', 'fe80::1', '::FFFF:192.168.0.1'])(
    'treats IPv6 %s as internal',
    (address) => {
      expect(isInternalAddress(address)).toBe(true);
    },
  );

  it.each(['203.0.113.7', '172.32.0.1', '2001:db8::1', '::ffff:203.0.113.7', 'not-an-ip'])(
    'treats %s as not internal',
    (address) => {
      expect(isInternalAddress(address)).toBe(false);
    },
  );
});
