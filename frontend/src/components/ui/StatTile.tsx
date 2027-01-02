import Link from 'next/link';
import { ArrowRight, type LucideIcon } from 'lucide-react';

type StatTileProps = {
  label: string;
  value: number | string;
  icon: LucideIcon;
  /** Icon tile colours; defaults to the brand tint */
  tone?: string;
  /** Makes the whole card a link, e.g. to the list behind the number */
  href?: string;
};

/** Design-system stat card: icon tile, serif number, label underneath. */
export default function StatTile({ label, value, icon: Icon, tone = 'bg-brand-50 text-brand-ink', href }: StatTileProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className={`${tone} flex h-10 w-10 items-center justify-center rounded-xl`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        {href && <ArrowRight className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden="true" />}
      </div>
      <p className="mt-4 font-display text-3xl font-semibold text-ink">{value}</p>
      <p className="mt-1 text-sm leading-5 text-slate-600">{label}</p>
    </>
  );
  const card = 'rounded-2xl border border-line bg-white p-5 shadow-sm';
  return href ? (
    <Link href={href} className={`${card} block transition hover:border-brand-200 hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}>
      {body}
    </Link>
  ) : (
    <div className={card}>{body}</div>
  );
}
