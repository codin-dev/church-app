import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

type SettingsLinkCardProps = {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
};

export default function SettingsLinkCard({ href, icon: Icon, title, description }: SettingsLinkCardProps) {
  return (
    <Link href={href}>
      <div className="bg-white rounded-2xl shadow-sm p-6 hover:shadow-lg transition cursor-pointer border border-line">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 mb-1"><Icon className="h-5 w-5 text-brand-ink" aria-hidden="true" />{title}</h2>
            <p className="text-sm text-slate-600">{description}</p>
          </div>
          <span aria-hidden="true" className="text-slate-400">›</span>
        </div>
      </div>
    </Link>
  );
}
