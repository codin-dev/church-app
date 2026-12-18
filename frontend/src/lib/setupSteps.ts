/**
 * Pure decisions of the wizard steps (colors, domain, backup, leader). No imports on purpose:
 * the node test loads this file as it is.
 */

export const NEUTRAL_PRIMARY = '#334155';
export const NEUTRAL_ACCENT = '#b45309';
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const MIN_TEXT_CONTRAST = 4.5;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

export type PreviewInput = { name?: string; shortName?: string; primaryColor?: string; accentColor?: string; logoUrl?: string };
export type PreviewData = { name: string; shortName: string; primaryColor: string; accentColor: string; logoUrl: string };

/** What the preview shows for what is typed so far: a color that is not a plain #rrggbb becomes the neutral one. */
export function previewValues(input: PreviewInput = {}): PreviewData {
  return {
    name: (input.name ?? '').trim(),
    shortName: (input.shortName ?? '').trim(),
    primaryColor: isHexColor(input.primaryColor) ? input.primaryColor.toLowerCase() : NEUTRAL_PRIMARY,
    accentColor: isHexColor(input.accentColor) ? input.accentColor.toLowerCase() : NEUTRAL_ACCENT,
    logoUrl: input.logoUrl ?? '',
  };
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** True when white text on this color reaches the AA ratio; the backend refuses a main color that fails. */
export function readableWithWhite(hex: string): boolean {
  return (1.05) / (luminance(hex) + 0.05) >= MIN_TEXT_CONTRAST;
}

export const CONTRAST_WARNING = 'Culoarea aceasta este prea deschisă: textul alb de pe butoane nu s-ar citi bine. Alege una mai închisă.';
export const COLOR_FORMAT_MESSAGE = 'Scrie culoarea în forma #rrggbb, de exemplu #334155.';

/** The warning for the main color, or an empty text when it is fine (or not a color yet). */
export function primaryColorWarning(value: string): string {
  return isHexColor(value) && !readableWithWhite(value) ? CONTRAST_WARNING : '';
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A loose check, only to catch a typo before sending; the backend is the judge. */
export function looksLikeEmail(value: string): boolean {
  return EMAIL_SHAPE.test(value.trim());
}

/** A message for the person: the error's own text unless it is empty, English or a browser's network text. */
export function friendlyError(error: unknown, fallback: string): string {
  const text = error instanceof Error ? error.message.trim() : '';
  if (!text || /failed to fetch|networkerror|load failed|invalid value|^unauthorized$|^session expired$|^error/i.test(text)) return fallback;
  return text;
}

type SavedSettings = Record<string, string | boolean | undefined> | null;

const text = (settings: SavedSettings, key: string): string => (typeof settings?.[key] === 'string' ? (settings![key] as string) : '');

/** The preview of what the backend has saved; `logoUrl` is computed by the caller from the logo version. */
export function previewFromSettings(settings: SavedSettings, logoUrl = ''): PreviewData {
  return previewValues({
    name: text(settings, 'church_name'), shortName: text(settings, 'church_short_name'),
    primaryColor: text(settings, 'church_primary_color'), accentColor: text(settings, 'church_accent_color'), logoUrl,
  });
}

// ---- Domain ----

export type DomainCheck = { resolves: string[]; matchesServer: boolean | null };
export type DomainVerdict = { tone: 'ok' | 'warn' | 'error'; text: string };

/** What the DNS answer means, in plain words. */
export function domainMessage(check: DomainCheck): DomainVerdict {
  const addresses = check.resolves.join(', ');
  if (check.resolves.length === 0) {
    return { tone: 'error', text: 'Adresa aceasta nu duce încă nicăieri. La firma de la care ai cumpărat adresa, adaugă înregistrarea DNS către serverul acesta, așteaptă câteva minute și verifică din nou.' };
  }
  if (check.matchesServer === true) return { tone: 'ok', text: 'Adresa duce la acest server. Poți merge mai departe.' };
  if (check.matchesServer === false) {
    return { tone: 'error', text: `Adresa duce la ${addresses}, care nu este acest server. Schimbă înregistrarea DNS la firma de la care ai cumpărat adresa, așteaptă câteva minute și verifică din nou.` };
  }
  return { tone: 'warn', text: `Adresa duce la ${addresses}. Nu pot afla adresa acestui server, așa că nu pot confirma că este cea potrivită. Dacă ești sigur că este, poți merge mai departe.` };
}

/** Applying is offered unless the address clearly leads elsewhere (the backend checks again). */
export function canApplyDomain(check: DomainCheck): boolean {
  return check.resolves.length > 0 && check.matchesServer !== false;
}

/** "https://biserica.ro/" or " Biserica.RO " becomes "biserica.ro". */
export function cleanDomain(input: string): string {
  return input.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/\/.*$/, '');
}

export function validSetupHost(host: string): boolean {
  const labels = host.split('.');
  return host.length <= 253 && labels.length >= 2 && /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(labels[labels.length - 1])
    && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

export function confirmedSetupTarget(host: string, result: { certificate: boolean; url: string }): URL | null {
  if (!validSetupHost(host) || !result.certificate || result.url !== `https://${host}`) return null;
  try {
    const target = new URL('/setup', result.url);
    return target.hostname === host ? target : null;
  } catch {
    return null;
  }
}

export function domainTarget(domain: string): string {
  return `https://${domain}/setup`;
}

/** True for an address typed as numbers (IPv4) or an IPv6 one: the certificate cannot match it. */
export function isIpHost(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
}

export type DomainFailure = {
  kind: 'busy_or_dns' | 'proxy' | 'restore_failed' | 'invalid' | 'other';
  message: string;
};

/** Backend messages are shown as they are; a missing one gets a plain fallback. */
export function classifyDomainApply(status: number, message: string): DomainFailure {
  if (status === 409) return { kind: 'busy_or_dns', message: message || 'Adresa nu poate fi pusă acum. Încearcă din nou peste câteva minute.' };
  if (status === 502) return { kind: 'proxy', message: message || 'Serverul nu a putut pune adresa acum. Încearcă din nou peste câteva minute.' };
  if (status === 500) {
    return { kind: 'restore_failed', message: message || 'Conexiunea sigură nu a putut fi pornită, iar configurarea anterioară nu a putut fi restaurată. Cere administratorului serverului să verifice proxy-ul (Caddy) înainte de a continua.' };
  }
  if (status === 400) return { kind: 'invalid', message: message || 'Adresa nu este validă.' };
  return { kind: 'other', message: message || 'Adresa nu a putut fi pusă. Încearcă din nou.' };
}

export function lostDomainResponse(domain: string): string {
  return `Nu am primit răspunsul serverului. Este posibil ca adresa să fi fost pusă totuși. Deschide ${domainTarget(domain)}: dacă se încarcă, continuă acolo. Dacă nu, așteaptă câteva minute și încearcă din nou.`;
}

// ---- Backup ----

export const BACKUP_SAME_SERVER_TEXT = 'Copia e pe același server. Dacă serverul se pierde, se pierde și copia.';
export const BACKUP_KEEP_SAFE_TEXT = 'Copia conține parole și chei. Păstreaz-o într-un loc sigur și nu o da nimănui. Pe server o poate citi doar administratorul serverului, iar pentru a o copia în altă parte ai nevoie de drepturile lui.';
export const BACKUP_LOST_RESPONSE = 'Nu am primit răspunsul serverului. Copia poate să se fi terminat totuși; încearcă din nou peste câteva minute.';

export function backupFailureMessage(status: number, message: string): string {
  if (status === 409) return message || 'O copie de siguranță este deja în curs. Așteaptă să se termine și încearcă din nou.';
  return message || 'Copia de siguranță nu a putut fi creată. Poți sări peste acest pas și o faci mai târziu.';
}

/** 1536 becomes "1,5 KB"; the decimal comma is the Romanian one. */
export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const text = unit === 0 ? String(Math.round(value)) : value.toFixed(1).replace('.', ',');
  return `${text} ${units[unit]}`;
}

// ---- Leader ----

export type LeaderFields = { firstName: string; lastName: string; gender: '' | 'M' | 'F'; birthDate: string };

/** Today as YYYY-MM-DD in the person's own time zone. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The leader's gender as sent: a men-only position implies it, so the form does not ask */
export function leaderGender(fields: LeaderFields, requiresMale: boolean): LeaderFields['gender'] {
  return requiresMale ? 'M' : fields.gender;
}

/** The first thing wrong with the form, or an empty text. The backend checks everything again. */
export function leaderProblem(fields: LeaderFields, today: string, requiresMale: boolean): string {
  if (!fields.firstName.trim()) return 'Scrie prenumele.';
  if (!fields.lastName.trim()) return 'Scrie numele.';
  if (!leaderGender(fields, requiresMale)) return 'Alege dacă este bărbat sau femeie.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.birthDate)) return 'Alege data nașterii.';
  if (fields.birthDate > today) return 'Data nașterii nu poate fi în viitor.';
  return '';
}

/** What the administrator is told after the leader was added. */
/** `roleName` is the Pastor role's own name; null when it could not be read (the text then says «rolul de conducător») */
export function leaderAddedText(title: string, roleName: string | null, isAdmin: boolean): string {
  const role = roleName ?? 'de conducător';
  if (isAdmin) return `Ai fost adăugat ca ${title.toLowerCase()}, iar contul tău a primit rolul ${role}.`;
  return `${title} a fost adăugat, dar încă nu are cont în aplicație. Dacă își face cont online, nu primește prin asta rolul ${role}: un administrator i-l dă din Utilizatori. Până atunci nu poate citi scrisorile confidențiale.`;
}

// ---- Documents ----

export const LEGAL_ACKNOWLEDGEMENT_TEXT = 'Textele GDPR sunt doar un punct de pornire. Biserica răspunde de varianta folosită.';
