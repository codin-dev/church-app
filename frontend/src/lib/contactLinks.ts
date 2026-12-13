/** Links that open the phone's dialer, SMS app or mail app for a member's contact details */

/** A phone number as dialers expect it: digits and a leading "+" only */
export function dialable(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  return trimmed.startsWith('+') ? `+${digits}` : digits;
}

export const telHref = (phone: string) => `tel:${dialable(phone)}`;
export const smsHref = (phone: string) => `sms:${dialable(phone)}`;
export const mailtoHref = (email: string) => `mailto:${email.trim()}`;

/**
 * Splits an e-mail address so a line break may fall after "@" and before each ".",
 * instead of in the middle of a word when it is wider than the screen.
 */
export function emailBreakParts(email: string): string[] {
  return email.split(/(?<=@)|(?=\.)/);
}
