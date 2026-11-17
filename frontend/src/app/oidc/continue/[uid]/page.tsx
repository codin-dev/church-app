'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import { api } from '@/lib/api';
import { readStoredAccessToken } from '@/lib/authSession';
import { abortOidc, continueOidc } from '@/lib/oidcContinue';

const post = (path: string) => api.postWithStatus(path);

/** The hub sent the person here to sign in: the church-app session confirms the login and the browser goes back to the hub */
export default function OidcContinuePage() {
  const { uid } = useParams<{ uid: string }>();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // Once per visit: a confirmed interaction cannot be confirmed again
    if (started.current || !uid) return;
    started.current = true;
    continueOidc(uid, { hasToken: () => !!readStoredAccessToken(), post }).then((result) => {
      if (result.kind === 'redirect') window.location.assign(result.url);
      else if (result.kind === 'login') router.replace(result.url);
      else setMessage(result.message);
    });
  }, [uid, router]);

  const cancel = async () => {
    setCancelling(true);
    const url = await abortOidc(uid, post);
    if (url) window.location.assign(url);
    else router.replace('/dashboard');
  };

  return (
    <PublicPageLayout>
      <main className="flex justify-center px-5 py-10 sm:py-16">
        <div className="max-w-md w-full bg-white rounded-3xl border border-line shadow-sheet p-7 sm:p-9 text-center">
          {message ? (
            <>
              <p className="text-xl text-ink mb-6" role="alert">{message}</p>
              <button
                type="button"
                onClick={cancel}
                disabled={cancelling}
                className="w-full min-h-14 rounded-2xl border border-line text-lg font-semibold text-ink disabled:opacity-60"
              >
                Anulează
              </button>
            </>
          ) : (
            <p className="text-xl text-ink" role="status">Se deschide biblioteca de cântări…</p>
          )}
        </div>
      </main>
    </PublicPageLayout>
  );
}
