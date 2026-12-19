import { CircleAlert, Info } from 'lucide-react';
import { kindLabels, sourceLabels, type Kind, type Year } from './timeline';

export default function TimelineSummary({ year, kinds }: { year: Year; kinds: Kind[] }) {
  const incomplete = year.coverageState === 'incomplete';
  const Icon = incomplete ? CircleAlert : Info;
  return <aside aria-label={`Totaluri pentru ${year.year}`} className="space-y-3">
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="font-semibold text-ink">Totaluri pentru {year.year}</h2>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-soft">
        <strong className="font-display text-4xl font-semibold tabular-nums text-ink">{year.totals.total}</strong>
        Înregistrări datate
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-1">
        {kinds.map(kind => <div key={kind} className="flex justify-between gap-2 border-t border-line pt-2 text-sm">
          <dt className="text-ink-soft">{kindLabels[kind]}</dt>
          <dd className="font-semibold tabular-nums">{year.totals.byKind[kind] ?? 0}</dd>
        </div>)}
      </dl>
    </section>
    <section className={incomplete
      ? 'rounded-xl border border-amber-500/45 bg-amber-500/10 p-4'
      : 'rounded-xl border border-line p-4'}>
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icon size={17} aria-hidden="true" /> {incomplete ? 'Acoperire incompletă' : 'Acoperire neverificată'}
      </h2>
      {incomplete ? <ul className="mt-1.5 space-y-1 text-sm text-ink-soft">
        {year.coverage.filter(source => source.status !== 'unverified').map(source =>
          <li key={source.source}>{sourceLabels[source.source]}: {source.status === 'no_dated_records'
            ? 'fără date verificate'
            : `înregistrări datate între ${source.firstRecordedYear} și ${source.lastRecordedYear}`}.</li>)}
      </ul> : <p className="mt-1.5 text-sm text-ink-soft">Evidențele disponibile pot avea goluri chiar și în anii cu înregistrări.</p>}
    </section>
  </aside>;
}
