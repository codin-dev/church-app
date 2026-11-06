import { describe, expect, it } from 'vitest';
import { rateLimitAddress } from '../rateLimitAddress';

describe('rateLimitAddress', () => {
  it('counts IPv4 per address, also when IPv4-mapped', () => {
    expect(rateLimitAddress('203.0.113.7')).toBe('203.0.113.7');
    expect(rateLimitAddress('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });

  it('counts IPv6 per /64, however the address is written', () => {
    const network = '2001:db8:aa:1::/64';
    expect(rateLimitAddress('2001:db8:aa:1::1')).toBe(network);
    expect(rateLimitAddress('2001:0db8:00aa:0001:ffff:1:2:3')).toBe(network);
    expect(rateLimitAddress('2001:DB8:AA:1:abcd::9')).toBe(network);
    expect(rateLimitAddress('2001:db8:aa:2::1')).not.toBe(network);
    expect(rateLimitAddress('::1')).toBe('0:0:0:0::/64');
    expect(rateLimitAddress('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  });

  it('leaves anything else as it is', () => {
    expect(rateLimitAddress('unknown')).toBe('unknown');
  });
});
