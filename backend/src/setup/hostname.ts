import { ValidationError } from '../utils/errors';

const INVALID = 'Domeniul nu este valid. Scrieți doar numele site-ului, de exemplu biserica.exemplu.ro, fără https://, fără port și fără adresă IP.';
const INTERNAL_TLDS = new Set([
  'localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'home', 'corp', 'private',
  'test', 'example', 'invalid', 'onion', 'arpa', 'host', 'docker',
]);
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/**
 * A public hostname with at least one dot, lowercased. Refuses IPs (any notation), URLs, ports, localhost,
 * internal names and trailing dots, before anything touches the network.
 */
export function parsePublicHostname(input: unknown): string {
  if (typeof input !== 'string') throw new ValidationError(INVALID);
  const host = input.trim().toLowerCase();
  if (host.length < 4 || host.length > 253) throw new ValidationError(INVALID);
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every(label => LABEL.test(label))) throw new ValidationError(INVALID);
  const tld = labels[labels.length - 1];
  // An all-numeric or hex-looking last label is how IPv4 forms (127.1, 0x7f.0.0.1) look; a real TLD has letters only
  if (!TLD.test(tld) || INTERNAL_TLDS.has(tld)) throw new ValidationError(INVALID);
  return host;
}
