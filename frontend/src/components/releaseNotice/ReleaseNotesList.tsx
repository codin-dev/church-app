import { noteBlocks } from '@/lib/releaseNotice';

export interface NotesEntry {
  version: string;
  /** Already formatted, shown after the version number. */
  date?: string;
  notes: string;
}

function Notes({ notes }: { notes: string }) {
  return (
    <div className="mt-2 space-y-2 text-lg text-slate-700">
      {noteBlocks(notes).map((block, i) =>
        block.kind === 'list' ? (
          <ul key={i} className="list-disc space-y-1 pl-6">
            {block.items.map((item, j) => <li key={j}>{item}</li>)}
          </ul>
        ) : (
          <p key={i}>{block.text}</p>
        ),
      )}
    </div>
  );
}

const heading = (e: NotesEntry) => (e.date ? `${e.version} · ${e.date}` : e.version);

/** Release notes, newest first: the first entry is open, older ones are collapsed. Text only, no markup. */
export default function ReleaseNotesList({ entries, olderOmitted = false }: { entries: NotesEntry[]; olderOmitted?: boolean }) {
  return (
    <div className="space-y-3">
      {entries.map((entry, i) =>
        i === 0 ? (
          <section key={entry.version}>
            <h3 className="text-lg font-semibold text-ink">{heading(entry)}</h3>
            <Notes notes={entry.notes} />
          </section>
        ) : (
          <details key={entry.version} className="rounded-xl border border-line px-3 py-2">
            <summary className="cursor-pointer text-lg font-semibold text-ink">{heading(entry)}</summary>
            <Notes notes={entry.notes} />
          </details>
        ),
      )}
      {olderOmitted && <p className="text-lg text-slate-600">… și alte versiuni mai vechi</p>}
    </div>
  );
}
