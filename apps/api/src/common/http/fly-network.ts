import { BlockList, isIP } from 'node:net';

/**
 * Fly's private network (6PN, `fdaa::/16`): only machines in our organisation get these
 * addresses. Fly's proxy puts one in `Fly-Client-IP` when one of our machines (the web app's
 * rewrite) called over Flycast; for public traffic the edge always sets the browser's address.
 */
const FLY_PRIVATE_PREFIX = 'fdaa::';
const FLY_PRIVATE_PREFIX_BITS = 16;

const flyPrivateNetwork = new BlockList();
flyPrivateNetwork.addSubnet(FLY_PRIVATE_PREFIX, FLY_PRIVATE_PREFIX_BITS, 'ipv6');

export function isFlyPrivateAddress(address: string): boolean {
  return isIP(address) === 6 && flyPrivateNetwork.check(address, 'ipv6');
}

/** Private, loopback, link-local and shared ranges: never a browser's address at Fly's edge. */
const INTERNAL_IPV4_SUBNETS: readonly (readonly [string, number])[] = [
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
];
const INTERNAL_IPV6_SUBNETS: readonly (readonly [string, number])[] = [
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
];
const IPV4_MAPPED_PREFIX = '::ffff:';

const internalNetworks = new BlockList();
for (const [prefix, bits] of INTERNAL_IPV4_SUBNETS) {
  internalNetworks.addSubnet(prefix, bits, 'ipv4');
}
for (const [prefix, bits] of INTERNAL_IPV6_SUBNETS) {
  internalNetworks.addSubnet(prefix, bits, 'ipv6');
}

/**
 * Whether an address is internal (includes Fly's private network). A `Fly-Client-IP` like this
 * was not set by Fly's edge for a browser, so it must not become a rate-limit bucket (F5).
 */
export function isInternalAddress(address: string): boolean {
  const mapped = address.toLowerCase().startsWith(IPV4_MAPPED_PREFIX)
    ? address.slice(IPV4_MAPPED_PREFIX.length)
    : address;
  const family = isIP(mapped);
  if (family === 4) {
    return internalNetworks.check(mapped, 'ipv4');
  }
  return family === 6 && internalNetworks.check(mapped, 'ipv6');
}
