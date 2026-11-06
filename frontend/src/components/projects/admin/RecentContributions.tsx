import Link from 'next/link';
import type { AdminContributionDto } from '@/lib/api/projects';
import { formatLei, formatRoDate } from '@/lib/projectFormat';

type Props = { projectId: number; items: AdminContributionDto[] };

export default function RecentContributions({ projectId, items }: Props) {
  return (
    <section aria-labelledby="recent-contributions" className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <h2 id="recent-contributions" className="font-display text-xl font-semibold text-ink">Ultimele contribuții</h2>
        <Link href={`/dashboard/projects/${projectId}/contributii`} className="text-sm font-semibold text-brand-ink hover:underline">
          Vezi toate →
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-ink-soft">Nu există încă nicio contribuție înregistrată.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {items.map(c => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <div className="min-w-0">
                <p className="font-semibold text-ink">
                  {c.kind === 'aggregate' ? c.description || 'Colectă' : c.memberName || c.description || 'Contribuție'}
                </p>
                <p className="text-sm text-ink-soft">
                  {formatRoDate(c.contributedOn)}
                  {c.stageTitle ? ` · ${c.stageTitle}` : ''}
                </p>
              </div>
              <p className="font-display text-lg font-semibold text-ink">{formatLei(c.amount)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
