'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import { api } from '@/lib/api';
import { API_BASE } from '@/lib/apiBase';
import { readStoredAccessToken } from '@/lib/authSession';
import { CONNECT_FAILED, abortOidc, apiOriginFor, continueOidc } from '@/lib/oidcContinue';

const post = (path: string) => api.postWithStatus(path);
const apiOrigin = () => apiOriginFor(API_BASE, window.location.origin);

/** The hub sent the person here to sign in: the church-app session confirms the login and the browser goes back to the hub */
export default function OidcContinuePage() {
  const { uid } = useParams<{ uid: string }>();
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [cancellable, setCancellable] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // Once per visit: a confirmed interaction cannot be confirmed again
    if (started.current || !uid) return;
    started.current = true;
    continueOidc(uid, { hasToken: () => !!readStoredAccessToken(), post, apiOrigin: apiOrigin() }).then((result) => {
      if (result.kind === 'redirect') window.location.assign(result.url);
      else if (result.kind === 'login') router.replace(result.url);
      else {
        setCancellable(result.cancellable);
        setMessage(result.message);
      }
    });
  }, [uid, router]);

  const cancel = async () => {
    setCancelling(true);
    const url = await abortOidc(uid, post, apiOrigin());
    if (url) window.location.assign(url);
    else {
      // The request could not be cancelled, so it is gone already: offering the button again would lead nowhere
      setCancellable(false);
      setMessage(CONNECT_FAILED);
    }
    setCancelling(false);
  };

  return (
    <PublicPageLayout>
      <main className="flex justify-center px-5 py-10 sm:py-16">
        <div className="max-w-md w-full bg-white rounded-3xl border border-line shadow-sheet p-7 sm:p-9 text-center">
          {message ? (
            <>
              <p className={`text-xl text-ink${cancellable ? ' mb-6' : ''}`} role="alert">{message}</p>
              {cancellable && (
                <button
                  type="button"
                  onClick={cancel}
                  disabled={cancelling}
                  className="w-full min-h-14 rounded-2xl border border-line text-lg font-semibold text-ink disabled:opacity-60"
                >
                  Anulează
                </button>
              )}
            </>
          ) : (
            <p className="text-xl text-ink" role="status">Se deschide biblioteca de cântări…</p>
          )}
        </div>
      </main>
    </PublicPageLayout>
  );
}
