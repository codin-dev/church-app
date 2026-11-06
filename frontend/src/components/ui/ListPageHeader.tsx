/** Button looks shared by list pages (design system: one primary per view, 48px tall). */
export const primaryButtonClass =
  'flex flex-1 items-center justify-center gap-2 whitespace-nowrap bg-brand text-white px-3 py-2 rounded-xl hover:bg-brand-deep transition min-h-12 sm:flex-none sm:px-6 disabled:opacity-50';
export const secondaryButtonClass =
  'flex flex-1 items-center justify-center gap-2 whitespace-nowrap bg-surface border border-line-strong text-slate-800 px-3 py-2 rounded-xl hover:bg-slate-50 transition min-h-12 sm:flex-none sm:px-6 disabled:opacity-50';
/** Wrapper card around a list's toolbar, rows and pagination. */
export const listCardClass = 'bg-white rounded-2xl shadow-sm border border-line p-4 sm:p-6';

interface ListPageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  /** Buttons; on phones they share one row */
  actions?: React.ReactNode;
}

/** Serif page title, count line underneath, actions on the right (below on phones). */
export default function ListPageHeader({ title, subtitle, actions }: ListPageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 mb-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">{title}</h1>
        {subtitle && <p className="text-slate-600 mt-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-3">{actions}</div>}
    </div>
  );
}
