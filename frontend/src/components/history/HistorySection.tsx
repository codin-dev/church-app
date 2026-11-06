'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { historyApi, HistoryEntry, HistoryRecord } from '@/lib/historyApi';

const dateTimeText = (iso: string) =>
  new Date(iso).toLocaleString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Value({ value }: { value: string | null }) {
  return value === null
    ? <span className="italic text-slate-500">necompletat</span>
    : <span className="break-words whitespace-pre-wrap">{value}</span>;
}

/**
 * Who changed what on a record, with every field's value before and after. Administrators
 * only; the API refuses everyone else. Nothing is fetched until it is asked for, and it comes
 * a page at a time.
 *
 * - `section` (default): a card of its own, closed until opened.
 * - `tab`: the content of a tab the person chose; loads at once, no card, no open/close.
 */
export default function HistorySection({ record, id, mode = 'section' }: {
  record: HistoryRecord;
  id: number;
  mode?: 'section' | 'tab';
}) {
  const inTab = mode === 'tab';
  const [open, setOpen] = useState(inTab);
  const [loaded, setLoaded] = useState(false);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const domId = `history-${record.replace(/\W/g, '-')}-${id}`;
  // One request at a time per record; an answer for a record no longer shown is dropped
  const recordKey = `${record}/${id}`;
  const current = useRef(recordKey);
  const inFlight = useRef<string | null>(null);
  current.current = recordKey;

  const load = async (before?: number) => {
    const key = `${recordKey}?${before ?? ''}`;
    if (inFlight.current === key) return;
    inFlight.current = key;
    setLoading(true);
    setFailed(false);
    try {
      const response = await historyApi.get(record, id, before);
      if (current.current !== recordKey) return;
      if (response.success && response.data) {
        const page = response.data;
        setEntries(current => (before ? [...current, ...page.entries] : page.entries));
        setNextBefore(page.hasMore ? page.nextBefore : null);
        setLoaded(true);
      }
    } catch {
      if (current.current === recordKey) setFailed(true);
    } finally {
      if (inFlight.current === key) inFlight.current = null;
      if (current.current === recordKey) setLoading(false);
    }
  };

  // Another record on the same page (navigating between members) starts closed again
  useEffect(() => {
    setOpen(inTab);
    setLoaded(false);
    setLoading(false);
    setFailed(false);
    setEntries([]);
    setNextBefore(null);
  }, [record, id, inTab]);

  useEffect(() => {
    if (open && !loaded && !loading) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loaded]);

  return (
    <section
      aria-labelledby={inTab ? undefined : `${domId}-heading`}
      aria-label={inTab ? 'Istoric modificări' : undefined}
      className={inTab ? '' : 'bg-white rounded-2xl shadow-sm p-4 sm:p-6 border border-line'}
    >
      {!inTab && <h2 id={`${domId}-heading`} className="text-xl font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${domId}-body`}
          onClick={() => setOpen(value => !value)}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          Istoric modificări
          <ChevronDown
            aria-hidden="true"
            className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h2>}

      {open && (
        <div id={`${domId}-body`} className={inTab ? '' : 'mt-4'}>
          {failed && (
            <p className="text-red-700">
              Istoricul nu a putut fi încărcat.{' '}
              <button type="button" onClick={() => load(loaded ? nextBefore ?? undefined : undefined)} className="font-semibold underline">
                Încearcă din nou
              </button>
            </p>
          )}
          {!failed && loaded && entries.length === 0 && (
            <p className="text-slate-600">Nicio modificare înregistrată încă.</p>
          )}

          {entries.length > 0 && (
            <ol className="flex flex-col gap-5">
              {entries.map(entry => (
                <li key={entry.id}>
                  <p className="text-ink font-medium">
                    {entry.text}
                    <span className="ml-1 text-sm font-normal text-slate-500">· {dateTimeText(entry.createdAt)}</span>
                  </p>
                  {entry.changes.length > 0 && (
                    <table className="mt-2 w-full table-fixed border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-slate-500">
                          <th scope="col" className="w-[38%] py-1.5 pr-3 font-semibold sm:w-[28%]">Câmp</th>
                          <th scope="col" className="py-1.5 pr-3 font-semibold">Înainte</th>
                          <th scope="col" className="py-1.5 font-semibold">După</th>
                        </tr>
                      </thead>
                      <tbody>
                        {entry.changes.map(change => (
                          <tr key={change.field} className="border-b border-line last:border-b-0 align-top">
                            <th scope="row" className="py-1.5 pr-3 text-left font-normal text-slate-600 break-words">{change.label}</th>
                            <td className="py-1.5 pr-3 text-slate-700"><Value value={change.from} /></td>
                            <td className="py-1.5 text-ink font-medium"><Value value={change.to} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </li>
              ))}
            </ol>
          )}

          {loading && <p className="mt-3 text-slate-600">Se încarcă…</p>}
          {nextBefore !== null && !loading && !failed && (
            <button
              type="button"
              onClick={() => load(nextBefore)}
              className="mt-4 text-sm font-semibold text-brand-ink hover:underline"
            >
              Mai vechi
            </button>
          )}
        </div>
      )}
    </section>
  );
}
