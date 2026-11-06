'use client';

import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Maximize } from 'lucide-react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import PresentationScreen from '@/components/projects/PresentationScreen';
import { usePresentationControls } from '@/components/projects/usePresentationControls';
import { useProjectData } from '@/components/projects/useProjectData';

const REFRESH_MS = 60000;
const NEXT_KEYS = ['ArrowRight', 'PageDown'];
const PREV_KEYS = ['ArrowLeft', 'PageUp'];

/** Projector mode: one stage of a project on a full-screen 16:9 navy slide, refreshed every minute. */
export default function PresentationPage() {
  return (
    <Suspense fallback={<Shell><Message>Se încarcă proiectul…</Message></Shell>}>
      <Presentation />
    </Suspense>
  );
}

function Presentation() {
  const { slug } = useParams<{ slug: string }>();
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const { data, error, loading, loggedIn } = useProjectData(slug, { refreshMs: REFRESH_MS });
  const { isFullscreen, idle, enterFullscreen } = usePresentationControls();
  const [origin, setOrigin] = useState<string | null>(null);

  useEffect(() => setOrigin(window.location.origin), []);

  const stages = useMemo(() => (data ? [...data.stages].sort((a, b) => a.position - b.position) : []), [data]);
  const requestedId = Number(search.get('etapa'));
  const stage =
    stages.find(s => s.id === requestedId) ?? stages.find(s => s.id === data?.currentStageId) ?? stages[0] ?? null;

  useEffect(() => {
    if (!stage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const step = NEXT_KEYS.includes(e.key) ? 1 : PREV_KEYS.includes(e.key) ? -1 : 0;
      if (step === 0) return;
      e.preventDefault();
      const target = stages[stages.findIndex(s => s.id === stage.id) + step];
      if (target) router.replace(`${pathname}?etapa=${target.id}`, { scroll: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, stages, pathname, router]);

  let content: ReactNode;
  if (data && stage) {
    const publicUrl = data.visibility === 'public' && origin ? `${origin}/proiecte/${encodeURIComponent(data.slug)}` : null;
    content = <PresentationScreen project={data} stage={stage} publicUrl={publicUrl} />;
  } else if (data) {
    content = <Message>Proiectul nu are încă etape de prezentat.</Message>;
  } else if (loading) {
    content = <Message>Se încarcă proiectul…</Message>;
  } else if (error === 'not_found') {
    const query = search.toString();
    const current = query ? `${pathname}?${query}` : pathname;
    content = (
      <Message>
        <p>
          {loggedIn
            ? 'Proiectul nu a fost găsit sau este disponibil doar membrilor.'
            : 'Proiectul nu a fost găsit sau este disponibil doar membrilor. Autentifică-te pe acest calculator pentru a-l prezenta.'}
        </p>
        {!loggedIn && (
          <Link
            href={`/login?redirectUrl=${encodeURIComponent(current)}`}
            className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-[clamp(1.125rem,1.4cqw,1.75rem)] font-semibold text-brand-deep transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Autentificare <span aria-hidden="true">→</span>
          </Link>
        )}
      </Message>
    );
  } else if (error === 'rate_limited') {
    content = <Message>Sunt multe cereri acum. Încearcă din nou peste un minut.</Message>;
  } else {
    content = <Message>Nu am putut încărca proiectul. Verifică internetul. Încercăm din nou în fiecare minut.</Message>;
  }

  return (
    <Shell hideCursor={idle}>
      {content}
      {/* Top centre: the only spot no slide uses (the QR code takes the top-right corner). */}
      {!isFullscreen && !idle && (
        <button
          type="button"
          onClick={enterFullscreen}
          className="absolute left-1/2 top-[0.9cqw] inline-flex -translate-x-1/2 min-h-12 items-center gap-2 rounded-xl bg-white/10 px-4 text-base font-semibold text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Maximize className="h-5 w-5" aria-hidden="true" />
          Ecran complet
        </button>
      )}
    </Shell>
  );
}

/** Full-viewport navy ground with a centred 16:9 stage that is the `@container` for every size. */
function Shell({ children, hideCursor = false }: { children: ReactNode; hideCursor?: boolean }) {
  return (
    <main className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-brand-deep text-white ${hideCursor ? 'cursor-none' : ''}`}>
      <div className="@container relative h-[min(100dvh,56.25vw)] w-[min(100vw,177.78dvh)] overflow-hidden">{children}</div>
    </main>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-[8cqw] text-center text-[clamp(1.25rem,2.2cqw,2.75rem)] leading-snug text-brand-50" role="status">
      {children}
    </div>
  );
}
