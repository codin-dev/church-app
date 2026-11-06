import { isIPv6 } from 'net';

/**
 * The address a per-IP limit counts by. One IPv6 subscriber usually holds a whole /64, so
 * counting single IPv6 addresses would give an attacker an unlimited supply; IPv4 (also when
 * written IPv4-mapped, ::ffff:1.2.3.4) is counted per address.
 */
export function rateLimitAddress(ip: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;

  const [head, tail = ''] = ip.toLowerCase().split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
    : left;
  return `${groups.slice(0, 4).map(group => parseInt(group || '0', 16).toString(16)).join(':')}::/64`;
}
