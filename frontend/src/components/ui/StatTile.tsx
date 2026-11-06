import type { LucideIcon } from 'lucide-react';

type StatTileProps = {
  label: string;
  value: number | string;
  icon: LucideIcon;
  /** Icon tile colours; defaults to the brand tint */
  tone?: string;
};

/** Design-system stat card: icon tile, serif number, label underneath. */
export default function StatTile({ label, value, icon: Icon, tone = 'bg-brand-50 text-brand-ink' }: StatTileProps) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <div className={`${tone} flex h-10 w-10 items-center justify-center rounded-xl`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <p className="mt-4 font-display text-3xl font-semibold text-ink">{value}</p>
      <p className="mt-1 text-sm leading-5 text-slate-600">{label}</p>
    </div>
  );
}
