import { createHash, randomInt } from 'crypto';

// No 0/O or 1/I/L: the code is read from a console and typed by hand
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const GROUP_LENGTH = 4;

/** Upper case, no separators, then XXXX-XXXX again; so "abcd efgh" and "ABCDEFGH" are the same code */
export function normalizeSetupCode(code: string): string {
  const compact = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return compact.length > GROUP_LENGTH ? `${compact.slice(0, GROUP_LENGTH)}-${compact.slice(GROUP_LENGTH)}` : compact;
}

/** A new code such as K7QM-2XPA, from the system random source */
export function generateSetupCode(): string {
  const pick = () => Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${pick()}-${pick()}`;
}

export function hashSetupCode(code: string): string {
  return createHash('sha256').update(normalizeSetupCode(code)).digest('hex');
}
