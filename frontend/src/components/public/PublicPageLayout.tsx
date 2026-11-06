'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import ChurchMark from '@/components/ChurchMark';
import { useChurchIdentity } from '@/hooks/useChurchIdentity';
import { FALLBACK_CHURCH_TITLE } from '@/lib/churchIdentity';

type PublicPageLayoutProps = {
  children: ReactNode;
  showHomeLink?: boolean;
};

export default function PublicPageLayout({
  children,
  showHomeLink = false,
}: PublicPageLayoutProps) {
  const church = useChurchIdentity();
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5">
          <Link href="/" className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus">
            <ChurchMark church={church} className={church.logoVersion ? '' : 'bg-brand'} />
            <span className="min-w-0">
              <span className="block font-semibold leading-tight tracking-tight text-slate-900">{church.name || FALLBACK_CHURCH_TITLE}</span>
              <span className="block text-xs text-slate-500">Portalul bisericii</span>
            </span>
          </Link>
          {showHomeLink && (
            <Link href="/" className="inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-brand-ink transition hover:text-brand-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              <span aria-hidden="true">←</span>
              <span className="hidden sm:inline">Înapoi la pagina principală</span>
              <span className="sm:hidden">Acasă</span>
            </Link>
          )}
        </div>
      </header>
      {children}
    </div>
  );
}
