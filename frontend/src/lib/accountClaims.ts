/** An account activated online that waits for approval (GET /account-claims). */
export type PendingClaim = {
  userId: number;
  memberId: number;
  memberName: string;
  channel: 'email' | 'phone';
  /** The contact the person proved with a code. */
  contact: string;
  /** The login the account will use. */
  login: string;
  memberEmail: string | null;
  memberPhone: string | null;
  requestedAt: string;
  /** False when the member left, died or was deleted after the claim: approval is refused then. */
  memberActive: boolean;
};

const PLACEHOLDER_EMAIL = /@temp\.(invalid|church\.ro)$/i;

/** The last 9 digits, so +40722…, 0040722… and 0722… compare equal. */
const phoneKey = (phone: string) => phone.replace(/\D/g, '').slice(-9);

export function channelLabel(channel: PendingClaim['channel']): string {
  return channel === 'phone' ? 'telefon' : 'email';
}

/** The member file's contacts other than the one used: a way to reach the real member and ask. */
export function otherContacts(claim: PendingClaim): string[] {
  const others: string[] = [];
  const email = claim.memberEmail?.trim();
  if (email && !PLACEHOLDER_EMAIL.test(email)
    && !(claim.channel === 'email' && email.toLowerCase() === claim.contact.trim().toLowerCase())) {
    others.push(email);
  }
  const phone = claim.memberPhone?.trim();
  if (phone && !(claim.channel === 'phone' && phoneKey(phone) === phoneKey(claim.contact))) {
    others.push(phone);
  }
  return others;
}

export function formatRequestedAt(iso: string): string {
  const parts = new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest',
  }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  return `${part('day')} ${part('month')} ${part('year')}, ${part('hour')}:${part('minute')}`;
}

/**
 * What the account will log in with. An email the member file does not have is flagged: approval writes it into
 * an empty file and sends it the welcome email, so it must belong to the member, not to whoever holds an old number.
 */
export function loginLabel(claim: PendingClaim): { text: string; newEmail: boolean } {
  if (PLACEHOLDER_EMAIL.test(claim.login)) return { text: 'numărul de telefon confirmat', newEmail: false };
  const fileEmail = claim.memberEmail?.trim().toLowerCase() ?? '';
  return { text: claim.login, newEmail: claim.login.trim().toLowerCase() !== fileEmail };
}
