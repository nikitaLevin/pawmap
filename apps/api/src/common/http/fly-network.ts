import { BlockList, isIP } from 'node:net';

/**
 * Fly's private network (6PN): only machines in our organisation get these addresses, so a
 * peer from this range is our own web app or Fly's proxy, never public traffic (F5).
 */
export const FLY_PRIVATE_NETWORK = 'fdaa::/16';

const FLY_PRIVATE_PREFIX = 'fdaa::';
const FLY_PRIVATE_PREFIX_BITS = 16;

const flyPrivateNetwork = new BlockList();
flyPrivateNetwork.addSubnet(FLY_PRIVATE_PREFIX, FLY_PRIVATE_PREFIX_BITS, 'ipv6');

export function isFlyPrivateAddress(address: string): boolean {
  return isIP(address) === 6 && flyPrivateNetwork.check(address, 'ipv6');
}
