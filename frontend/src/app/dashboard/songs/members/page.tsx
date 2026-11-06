'use client';

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';

/** Singers' access is given from "Utilizatori și acces" now; this page only points there. */
export default function SongsMembersPage() {
  const { user } = useAuth();
  const isAdmin = user?.roles.includes('admin') ?? false;

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/songs" className="font-semibold text-brand hover:underline">← Înapoi la Cântări</Link>
      <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight text-ink">Grup cântăreți</h1>
      <div className="mt-4 rounded-2xl border border-line bg-white p-6">
        <p className="text-lg text-ink">
          Accesul la cântări se dă acum din pagina <strong>Utilizatori și acces</strong>, cu rolurile
          „Cântăreț – vizualizare” (vede și transpune cântările) și „Cântăreț – administrare” (le și modifică).
        </p>
        {isAdmin ? (
          <Link
            href="/dashboard/users?role=cantaret_view"
            className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep"
          >
            Deschide Utilizatori și acces →
          </Link>
        ) : (
          <p className="mt-4 text-slate-600">Roagă un administrator să îți dea accesul de care ai nevoie.</p>
        )}
      </div>
    </div>
  );
}
