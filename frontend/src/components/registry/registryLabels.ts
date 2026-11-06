import { CERTIFICATE_STAFF_PERMISSIONS, hasAnyPermission } from '@/lib/access';
import type { RegistryEntryDto, RegistrySourceType } from '@/lib/api/registry';

/** Where an automatic row's source document lives in the dashboard, and who may open it (as in menuConfig). */
const SOURCE_PAGES: Record<RegistrySourceType, { href: string; permissions: string[] }> = {
  certificate: { href: '/dashboard/requests', permissions: CERTIFICATE_STAFF_PERMISSIONS },
  certificate_request: { href: '/dashboard/requests', permissions: CERTIFICATE_STAFF_PERMISSIONS },
  registration_request: { href: '/dashboard/registrations', permissions: ['view_registrations'] },
  baptism_request: { href: '/dashboard/baptism-requests', permissions: ['view_baptism_requests'] },
  letter: { href: '/dashboard/letters', permissions: ['view_letters'] },
};

/** The source page, or null when the source is gone or the viewer may not open that page. */
export function sourceHref(entry: RegistryEntryDto, hasPermission: (permission: string) => boolean): string | null {
  if (!entry.sourceType || !entry.sourceExists) return null;
  const page = SOURCE_PAGES[entry.sourceType];
  return hasAnyPermission(hasPermission, page.permissions) ? page.href : null;
}

function sourceLabel(entry: RegistryEntryDto): string {
  if (entry.isLegacyImport) return 'Importat';
  if (entry.category === 'certificate' || entry.category === 'letter') return 'Generată automat';
  if (entry.category === 'manual') return 'Manual';
  return 'Din cereri';
}

const REQUEST_CATEGORIES = ['registration_request', 'baptism_request', 'certificate_request'];

/** How a request row ended, read from the request itself; null for rows that are not requests. */
export function requestOutcome(entry: RegistryEntryDto): { label: string; tone: string } | null {
  if (!REQUEST_CATEGORIES.includes(entry.category) || !entry.sourceExists || entry.cancelledAt) return null;
  return entry.sourceRejected
    ? { label: 'Respinsă', tone: 'bg-red-50 text-red-800' }
    : { label: 'Aprobată', tone: 'bg-emerald-50 text-emerald-800' };
}

/** The grey line under a row's subject: counterparty, links, source, who took it, why it was cancelled. */
export function secondaryLine(entry: RegistryEntryDto): string {
  const parts: string[] = [];
  if (entry.counterparty) parts.push(entry.counterparty);
  if (entry.linkedNumber) parts.push(`la nr. ${entry.linkedNumber}`);
  if (entry.resolvedByNumber) parts.push(`rezolvată prin nr. ${entry.resolvedByNumber}`);
  parts.push(sourceLabel(entry));
  if (entry.category === 'manual' && !entry.isLegacyImport && entry.createdByName) parts.push(`cerut de ${entry.createdByName}`);
  if (entry.cancelledAt && entry.cancelReason) parts.push(`Anulat: ${entry.cancelReason}`);
  if (entry.sourceType && !entry.sourceExists) parts.push('Documentul a fost șters din aplicație');
  return parts.join(' · ');
}
