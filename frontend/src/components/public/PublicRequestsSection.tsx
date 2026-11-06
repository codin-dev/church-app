'use client';

import Link from 'next/link';
import { useChurchIdentity } from '@/hooks/useChurchIdentity';
import type { ModuleKey } from '@/lib/modules';

type PublicRequestOption = {
  href: string;
  title: string;
  description: string;
  icon: string;
  iconClass: string;
  cta: string;
  isAccountClaim?: boolean;
  /** The card disappears while this module is switched off. */
  module?: ModuleKey;
};

const requests: PublicRequestOption[] = [
  {
    href: '/register',
    title: 'Înscriere ca membru',
    description: 'Completează formularul dacă dorești să devii membru al bisericii.',
    icon: '＋',
    iconClass: 'bg-brand-50 text-brand-ink',
    cta: 'Completează cererea',
  },
  {
    href: '/baptism-request',
    title: 'Cerere de botez',
    description: 'Trimite o cerere pentru botezul în apă.',
    icon: '◌',
    iconClass: 'bg-teal-50 text-teal-800',
    cta: 'Completează cererea',
    module: 'baptism_requests',
  },
  {
    href: '/claim-account',
    title: 'Activează-ți contul',
    description: 'Ești membru al bisericii? Activează-ți contul folosind numărul de telefon înregistrat.',
    icon: '↗',
    iconClass: 'bg-amber-50 text-amber-800',
    cta: 'Activează contul',
    isAccountClaim: true,
  },
  {
    href: '/certificate-request',
    title: 'Solicită o adeverință',
    description: 'Cere eliberarea unei adeverințe de la biserică.',
    icon: '▤',
    iconClass: 'bg-violet-50 text-violet-800',
    cta: 'Completează cererea',
  },
];

type PublicRequestsSectionProps = {
  variant: 'cards' | 'compact';
  description: string;
  eyebrow?: string;
  showAccountClaim?: boolean;
};

export default function PublicRequestsSection({
  variant,
  description,
  eyebrow,
  showAccountClaim = true,
}: PublicRequestsSectionProps) {
  const { disabledModules } = useChurchIdentity();
  const visibleRequests = requests.filter(
    (request) => (showAccountClaim || !request.isAccountClaim) && !(request.module && disabledModules.includes(request.module)),
  );

  return (
    <section aria-labelledby="public-requests-heading">
      <div className={variant === 'cards' ? 'mb-5' : ''}>
        {eyebrow && (
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-brand-ink">{eyebrow}</p>
        )}
        <h2
          id="public-requests-heading"
          className={variant === 'cards'
            ? 'mt-1 text-2xl font-bold tracking-tight text-slate-950'
            : 'text-lg font-semibold text-slate-900'}
        >
          Cereri
        </h2>
        <p className={variant === 'cards' ? 'mt-2 text-sm leading-6 text-slate-600' : 'mt-1 text-sm text-slate-600'}>
          {description}
        </p>
      </div>

      {variant === 'cards' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {visibleRequests.map((request) => (
            <Link
              key={request.href}
              href={request.href}
              className="group flex min-h-40 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl text-lg ${request.iconClass}`} aria-hidden="true">{request.icon}</span>
              <span className="font-semibold text-slate-900">{request.title}</span>
              <span className="mt-1 text-sm leading-5 text-slate-600">{request.description}</span>
              <span className="mt-auto pt-4 text-sm font-semibold text-brand-ink">{request.cta} <span aria-hidden="true">→</span></span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {visibleRequests.map((request) => (
            <Link
              key={request.href}
              href={request.href}
              className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span>
                <span className="block font-semibold text-slate-900">{request.title}</span>
                <span className="mt-1 block text-sm text-slate-600">{request.description}</span>
              </span>
              <span className="text-lg text-brand-ink transition-transform group-hover:translate-x-1" aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
