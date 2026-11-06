import { HandCoins, Users } from 'lucide-react';
import type { PublicContributionDto } from '@/lib/api/projects';
import { formatCount, formatLei } from '@/lib/projectFormat';

const longDate = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** „28 septembrie 2026” — easier to read than 28.09.2026. */
export function formatLongDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? isoDate : longDate.format(d);
}

const METHOD_LABEL = { cash: 'Numerar', transfer: 'Transfer bancar', card: 'Card' } as const;

function kindLabel(c: PublicContributionDto): string {
  if (c.kind === 'individual') return c.method ? METHOD_LABEL[c.method] : 'Contribuție';
  return c.envelopeCount ? `Colectă · ${formatCount(c.envelopeCount, 'plic', 'plicuri')}` : 'Colectă';
}

type Props = { items: PublicContributionDto[]; stageTitles: Map<number, string> };

/** Read-only list: when, what kind, for which stage, how much. Never who. */
export default function PublicContributionList({ items, stageTitles }: Props) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
      {items.map((c, i) => {
        const Icon = c.kind === 'aggregate' ? Users : HandCoins;
        const stage = c.stageId !== null ? stageTitles.get(c.stageId) : undefined;
        return (
          <li key={`${c.contributedOn}-${i}`} className="flex items-center gap-4 px-5 py-4">
            <span aria-hidden="true" className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-ink sm:flex">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold leading-6 text-ink">{formatLongDate(c.contributedOn)}</p>
              <p className="text-base leading-6 text-ink">{kindLabel(c)}</p>
              <p className="text-base leading-6 text-ink-soft">{stage ?? 'Proiectul în general'}</p>
            </div>
            <p className="shrink-0 whitespace-nowrap font-display text-xl font-semibold text-ink">{formatLei(c.amount)}</p>
          </li>
        );
      })}
    </ul>
  );
}
