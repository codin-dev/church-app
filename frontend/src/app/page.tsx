'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import PublicRequestsSection from '@/components/public/PublicRequestsSection';
import PublicChurchLocation from '@/components/public/PublicChurchLocation';
import AccentRule from '@/components/ui/AccentRule';

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    // If user is authenticated, redirect to dashboard
    if (!loading && user) {
      router.push('/dashboard');
    }
  }, [user, loading, router]);

  // Show loading while checking auth
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center" role="status">
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-brand-100 border-t-focus mx-auto"></div>
          <p className="mt-4 text-sm text-slate-600">Se încarcă...</p>
        </div>
      </div>
    );
  }

  // Don't render if user is authenticated (will redirect)
  if (user) {
    return null;
  }

  return (
    <PublicPageLayout>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-12 sm:px-8 sm:pt-16">
        <section className="mb-10 max-w-3xl">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-brand-ink">Bine ai venit</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Cum te putem ajuta?
          </h1>
          <AccentRule className="mt-4" />
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
            Autentifică-te în cont sau trimite o cerere către biserică.
          </p>
        </section>

        <div className="grid gap-8 lg:grid-cols-[0.85fr_1.5fr]">
          <section aria-labelledby="account-heading" className="flex flex-col justify-between rounded-3xl bg-brand-deep p-7 text-white shadow-xl shadow-brand-deep/10 sm:p-9">
            <div>
              <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-xl" aria-hidden="true">
                ↗
              </div>
              <p className="text-sm font-medium text-brand-200">Ai deja un cont?</p>
              <h2 id="account-heading" className="mt-2 text-2xl font-bold tracking-tight">Contul tău</h2>
              <p className="mt-3 leading-6 text-brand-100/80">
                Intră în cont pentru a accesa serviciile destinate membrilor.
              </p>
            </div>
            <Link
              href="/login"
              className="mt-8 inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-5 py-3 font-semibold text-brand-deep transition hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Autentificare <span className="ml-2" aria-hidden="true">→</span>
            </Link>
          </section>

          <PublicRequestsSection
            variant="cards"
            eyebrow="Servicii publice"
            description="Alege formularul potrivit pentru solicitarea ta."
          />
        </div>
        <PublicChurchLocation />
      </main>
    </PublicPageLayout>
  );
}
