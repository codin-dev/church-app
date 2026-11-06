'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ProjectDataError } from './useProjectData';

type ProjectPageStateProps = {
  loading: boolean;
  error: ProjectDataError | null;
  loggedIn: boolean;
};

/** Loading / not-found / network states shared by the public project and stage pages. */
export default function ProjectPageState({ loading, error, loggedIn }: ProjectPageStateProps) {
  const pathname = usePathname();

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16 text-center text-ink-soft" role="status">
        Se încarcă proiectul…
      </div>
    );
  }

  const notFound = error === 'not_found';
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-5 px-5 py-16 text-center">
      <p className="text-lg leading-7 text-ink-body">
        {notFound
          ? 'Proiectul nu a fost găsit sau este disponibil doar membrilor.'
          : error === 'rate_limited'
            ? 'Sunt multe cereri acum. Încearcă din nou peste un minut.'
            : 'Nu am putut încărca proiectul. Verifică conexiunea și încearcă din nou.'}
      </p>
      {notFound && !loggedIn && (
        <Link
          href={`/login?redirectUrl=${encodeURIComponent(pathname)}`}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 font-semibold text-white transition hover:bg-brand-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Autentificare <span aria-hidden="true">→</span>
        </Link>
      )}
      {!notFound && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-line-strong bg-white px-5 font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Încearcă din nou
        </button>
      )}
    </div>
  );
}
