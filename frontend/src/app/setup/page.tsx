'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { readStoredAccessToken } from '@/lib/authSession';
import { LOGIN_BACK_TO_SETUP, codeFromSearch, nextStep, setupApi, moveStep, settleStep, type SetupStatus, type SetupStep } from '@/lib/setup';
import { StepView } from '@/components/setup/steps';
import { ProxyManagedContext } from '@/components/setup/ProxyManagedContext';
import FinishStep from '@/components/setup/FinishStep';
import { useSavedSettings } from '@/components/setup/useSavedSettings';
import { churchLogoSrc } from '@/lib/churchIdentity';
import { previewFromSettings } from '@/lib/setupSteps';

// The space above a card is padding on its wrapper: a top margin on the card would collapse through the wrapper
const cardClass = 'mx-auto max-w-xl rounded-3xl border border-[#e6dcc6] bg-white p-8 text-lg text-stone-800 shadow-xl shadow-stone-900/5';

export default function SetupPage() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState('');
  const [current, setCurrent] = useState<SetupStep | null>(null);
  const [finishing, setFinishing] = useState(false);
  const navigating = useRef(false);
  const router = useRouter();
  const pathname = usePathname();

  // Take the code out of the address before anything else can read or send it. A bare
  // history.replaceState does not stick: the App Router keeps its own canonical URL and writes it
  // back on its next state update. router.replace changes that URL itself.
  useEffect(() => {
    const fromAddress = codeFromSearch(window.location.search);
    if (fromAddress === null) return;
    setCode(fromAddress);
    router.replace(pathname, { scroll: false });
  }, [router, pathname]);

  const { settings, reload: reloadSettings } = useSavedSettings(Boolean(status?.adminExists) && Boolean(readStoredAccessToken()));

  const load = useCallback(async (): Promise<SetupStatus | null> => {
    try {
      const result = await setupApi.status();
      if (!result.ok) throw new Error('status');
      setStatus(result.data);
      setFailed(false);
      return result.data;
    } catch {
      setFailed(true);
      return null;
    }
  }, []);

  useEffect(() => {
    load().then(loaded => {
      if (!loaded) return;
      if (!loaded.required) window.location.replace('/login');
      else {
        const next = nextStep(loaded.steps, loaded.proxyManaged === true);
        setCurrent(next ?? 'documents');
        setFinishing(next === null);
      }
    });
  }, [load]);

  const navigate = useCallback(
    async (direction: 'back' | 'next') => {
      // A second tap while a move is under way must not jump over a step
      if (navigating.current) return;
      navigating.current = true;
      try {
        if (finishing) {
          // From the closing page back to the last step
          if (direction === 'back') setFinishing(false);
          return;
        }
        const loaded = await load();
        setCurrent(step => (step ? moveStep(step, direction, loaded?.proxyManaged === true, Boolean(loaded?.adminExists)) : step));
        if (loaded && !loaded.required) window.location.replace('/login');
      } finally {
        navigating.current = false;
      }
    },
    [load, finishing],
  );

  const finish = useCallback(async () => {
    if (navigating.current) return;
    navigating.current = true;
    try {
      const loaded = await load();
      if (loaded && !loaded.required) window.location.replace('/login');
      else setFinishing(true);
    } finally {
      navigating.current = false;
    }
  }, [load]);

  if (failed) {
    return (
      <div className="min-h-screen bg-[#faf5ea] px-4 pt-16">
        <p role="alert" className={cardClass}>Nu am putut citi starea configurării. Verifică dacă aplicația pornește și reîncarcă pagina.</p>
      </div>
    );
  }
  if (!status || !current) {
    return <div className="min-h-screen bg-[#faf5ea]" aria-busy="true"><p className="sr-only" role="status">Se încarcă…</p></div>;
  }
  // The administrator exists but this browser has no session: the next steps need it
  if (status.adminExists && current !== 'admin' && !readStoredAccessToken()) {
    return (
      <div className="min-h-screen bg-[#faf5ea] px-4 pt-16">
        <div className={cardClass}>
          <h1 className="font-display text-3xl font-semibold text-stone-900">Intră în cont pentru a continua</h1>
          <p className="mt-4">Contul de administrator a fost creat. Intră cu adresa și parola alese, iar configurarea continuă de unde a rămas.</p>
          <a href={LOGIN_BACK_TO_SETUP} className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-brand px-6 font-semibold text-white">Mergi la autentificare</a>
        </div>
      </div>
    );
  }
  const shared = {
    steps: status.steps, initialCode: code, onNavigate: navigate, onFinish: finish, settings, reloadSettings,
    preview: previewFromSettings(settings, churchLogoSrc({ logoVersion: typeof settings?.church_logo_version === 'string' ? settings.church_logo_version : '' })),
  };
  return (
    <ProxyManagedContext.Provider value={status.proxyManaged === true}>
      {finishing ? <FinishStep {...shared} /> : <StepView step={settleStep(current, status.proxyManaged === true)} {...shared} />}
    </ProxyManagedContext.Provider>
  );
}
