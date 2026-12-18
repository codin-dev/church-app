import { BlockList, isIP } from 'net';
import { isPublicIPv4 } from '../setup/addressGuard';

const globalIPv6 = new BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');
const reservedIPv6 = new BlockList();
for (const [network, bits] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) reservedIPv6.addSubnet(network, bits, 'ipv6');

/** Require public IPv4 or native IPv6 global unicast. Reject mapped, translation and tunnel addresses. */
export function isBlockedAddress(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, '');
  if (bare.includes('%')) return true;
  switch (isIP(bare)) {
    case 4: return !isPublicIPv4(bare);
    case 6: return !globalIPv6.check(bare, 'ipv6') || reservedIPv6.check(bare, 'ipv6');
    default: return true;
  }
}

/** True when the URL host is an IP literal (IPv6 in brackets, as URL.hostname gives it). */
export function isIpLiteral(hostname: string): boolean {
  return isIP(hostname.replace(/^\[|\]$/g, '')) !== 0;
}
