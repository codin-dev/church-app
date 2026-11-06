import { Member } from '@/types';

type StatusStyle = { label: string; className: string };

const STATUS_STYLES: Record<Member['member_status'], StatusStyle> = {
  active: { label: 'Activ', className: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
  transfer: { label: 'Transferat', className: 'bg-brand-50 border-brand-200 text-brand-ink' },
  excluded: { label: 'Exclus', className: 'bg-red-50 border-red-200 text-red-700' },
  deceased: { label: 'Decedat', className: 'bg-slate-100 border-slate-200 text-slate-700' },
  manual: { label: 'Inactiv', className: 'bg-amber-50 border-amber-100 text-amber-900' },
};

/** Status pill, always with a word (design system rule). */
export function MemberStatusBadge({ status }: { status?: Member['member_status'] }) {
  const style = STATUS_STYLES[status || 'active'] || STATUS_STYLES.active;
  return (
    <span className={`inline-flex w-fit whitespace-nowrap px-2.5 py-0.5 rounded-full border text-xs font-semibold ${style.className}`}>
      {style.label}
    </span>
  );
}

/** Only the exception is labelled: registered members are the norm, so they get no tag. */
export const dependentLabel = (member: Member) =>
  member.is_registered_member ? null : 'Aparținător';

/** "0722123456" → "0722 123 456"; anything else is returned as typed. */
export function formatPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return phone.trim();
}

export const phoneHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export function getInitials(member: Member): string {
  const first = member.first_name?.[0] || '';
  const last = member.last_name?.[0] || '';
  return (last + first).toUpperCase() || member.full_name?.[0]?.toUpperCase() || '?';
}
