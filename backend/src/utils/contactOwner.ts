/**
 * One email or phone belongs to one account. When several members are listed with the same
 * contact, a registered member comes first: a dependent listed with a parent's contact cannot
 * activate with it, and a dependent's account does not stop the registered member from doing
 * so. Between equals (spouses, or dependents with no registered member beside them) the
 * contact belongs to nobody: the secretary or an administrator sorts it out.
 */

interface ContactSharer {
  id: number;
  is_registered_member: boolean;
  has_account: boolean;
}

/** Who may activate an account with the contact: one member, a contact shared by equals, or nobody. */
export function contactClaimant<T extends ContactSharer>(sharers: T[]): T | 'shared' | null {
  const registered = sharers.filter(sharer => sharer.is_registered_member);
  const contenders = registered.length > 0 ? registered : sharers;
  if (contenders.length > 1) return 'shared';
  const [claimant] = contenders;
  return claimant && !claimant.has_account ? claimant : null;
}

/** The account a contact logs in to: a registered member's before a dependent's, never a guess between equals. */
export function contactAccountOwner<T extends { is_registered_member: boolean }>(accounts: T[]): T | 'shared' | null {
  const registered = accounts.filter(account => account.is_registered_member);
  const contenders = registered.length > 0 ? registered : accounts;
  if (contenders.length > 1) return 'shared';
  return contenders[0] ?? null;
}

/** Both stored forms of a Romanian mobile number, as digits: 40722… and 0722…. */
export function phoneDigitVariants(phone: string): string[] {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('40')) return [digits, `0${digits.slice(2)}`];
  if (digits.startsWith('0')) return [`4${digits}`, digits];
  return [digits];
}
