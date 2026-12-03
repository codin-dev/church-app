import { compareVersions } from './versions';

export type ChangelogSection = { version: string; notes: string };

const HEADING = /^## \[(\d+\.\d+\.\d+)\]/;

/** Every `## [X.Y.Z]` section of a changelog (Unreleased ignored), newest first. */
export function parseChangelog(text: string): ChangelogSection[] {
  const sections: ChangelogSection[] = [];
  let current: { version: string; lines: string[] } | null = null;

  const close = () => {
    if (current) sections.push({ version: current.version, notes: current.lines.join('\n') });
    current = null;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const heading = HEADING.exec(rawLine);
    if (heading) {
      close();
      current = { version: heading[1], lines: [] };
    } else if (rawLine.startsWith('## ')) {
      close();
    } else if (current && rawLine.trim() !== '') {
      current.lines.push(rawLine.trimEnd());
    }
  }
  close();

  return sections.sort((a, b) => compareVersions(b.version, a.version));
}
