import Link from 'next/link';
import type { AdminContributionDto } from '@/lib/api/projects';
import { formatLei, formatRoDate } from '@/lib/projectFormat';

const METHOD_LABEL = { cash: 'Numerar', transfer: 'Transfer bancar', card: 'Card' } as const;

type Props = { projectId: number; items: AdminContributionDto[] };

export default function ContributionsTable({ projectId, items }: Props) {
  if (items.length === 0) {
    return <p className="rounded-2xl border border-line bg-white px-5 py-8 text-center text-ink-soft">Nu există contribuții pentru filtrele alese.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white shadow-sm">
      <table className="w-full text-left">
        <caption className="sr-only">Contribuțiile proiectului</caption>
        <thead>
          <tr className="border-b border-line text-sm text-ink-soft">
            <th scope="col" className="px-5 py-3 font-semibold">Data</th>
            <th scope="col" className="px-5 py-3 font-semibold">Contribuție</th>
            <th scope="col" className="px-5 py-3 font-semibold">Etapa</th>
            <th scope="col" className="px-5 py-3 text-right font-semibold">Suma</th>
            <th scope="col" className="px-5 py-3"><span className="sr-only">Acțiuni</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map(c => {
            const label = c.kind === 'aggregate' ? c.description || 'Colectă' : c.memberName || 'Anonim';
            const detail = c.kind === 'aggregate'
              ? c.envelopeCount ? `Colectă · ${c.envelopeCount} plicuri` : 'Colectă'
              : c.method ? METHOD_LABEL[c.method] : '';
            return (
              <tr key={c.id}>
                <td className="whitespace-nowrap px-5 py-3 text-ink">{formatRoDate(c.contributedOn)}</td>
                <td className="px-5 py-3">
                  <p className="font-semibold text-ink">{label}</p>
                  {detail && <p className="text-sm text-ink-soft">{detail}</p>}
                </td>
                <td className="px-5 py-3 text-ink">{c.stageTitle ?? 'Proiectul în general'}</td>
                <td className="whitespace-nowrap px-5 py-3 text-right font-display text-lg font-semibold text-ink">{formatLei(c.amount)}</td>
                <td className="px-5 py-3 text-right">
                  <Link href={`/dashboard/projects/${projectId}/contributii/${c.id}`} aria-label={`Editează contribuția din ${formatRoDate(c.contributedOn)}, ${formatLei(c.amount)}`}
                    className="inline-flex min-h-12 items-center px-3 font-semibold text-brand-ink hover:underline">Editează</Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
