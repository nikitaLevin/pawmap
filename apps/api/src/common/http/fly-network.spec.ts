import { describe, expect, it } from 'vitest';

import { isInternalAddress } from './fly-network.js';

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
