export interface ReleaseNotice {
  current: string;
  updateAvailable: {
    latest: string;
    missing: { version: string; publishedAt: string; notes: string }[];
    olderVersionsOmitted: boolean;
  } | null;
  whatsNew: { from: string | null; versions: { version: string; notes: string }[] } | null;
}

export type NoticeKind = 'update_available' | 'whats_new';

export type NoteBlock = { kind: 'list'; items: string[] } | { kind: 'paragraph'; text: string };

/** Splits release notes into lists (`- ` lines) and paragraphs. Everything stays plain text. */
export function noteBlocks(notes: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const raw of notes.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('- ')) {
      const item = line.slice(2).trim();
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'list') last.items.push(item);
      else blocks.push({ kind: 'list', items: [item] });
    } else {
      blocks.push({ kind: 'paragraph', text: line });
    }
  }
  return blocks;
}

/** "1 versiune", "2 versiuni", "20 de versiuni" (Romanian adds "de" from 20, and for multiples of 100). */
export function versionsBehind(n: number): string {
  if (n === 1) return '1 versiune';
  const rest = n % 100;
  return rest === 0 || rest >= 20 ? `${n} de versiuni` : `${n} versiuni`;
}

const dateFormat = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' });

export function formatReleaseDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

/** The one notice to show on this page load: "what is new" first, else the update notice. */
export function noticeToShow(n: ReleaseNotice): { kind: NoticeKind; version: string } | null {
  if (n.whatsNew) return { kind: 'whats_new', version: n.current };
  if (n.updateAvailable) return { kind: 'update_available', version: n.updateAvailable.latest };
  return null;
}
