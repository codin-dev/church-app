'use client';

import { useState, Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useWebAuthn } from '@/hooks/useWebAuthn';
import FirstLoginPasskeyPrompt from '@/components/auth/FirstLoginPasskeyPrompt';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import PublicRequestsSection from '@/components/public/PublicRequestsSection';
import AccentRule from '@/components/ui/AccentRule';
import { safeRedirectPath } from '@/lib/safeRedirect';

function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [showPasskeyPrompt, setShowPasskeyPrompt] = useState(false);
  const { login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  // Only a path inside the app: the parameter can be set by anyone who sends a link
  const redirectUrl = safeRedirectPath(searchParams.get('redirectUrl'));

  // WebAuthn hook
  const {
    config: webAuthnConfig,
    isAvailable: isWebAuthnAvailable,
    isConditionalUIAvailable,
    authenticate: authenticateWithPasskey,
  } = useWebAuthn();

  // Handle traditional password login
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(email, password);

      // Show first-login passkey prompt if applicable
      // The modal component will handle its own visibility logic
      console.log('✅ Login successful - showing passkey prompt');
      setShowPasskeyPrompt(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eroare la autentificare');
    } finally {
      setLoading(false);
    }
  };

  // Handle passkey prompt close (called by modal when dismissed or completed)
  const handlePasskeyPromptClose = () => {
    setShowPasskeyPrompt(false);
    router.push(redirectUrl);
  };

  // Handle when modal decides not to show (auto-redirect)
  const handlePasskeyPromptSkip = () => {
    setShowPasskeyPrompt(false);
    router.push(redirectUrl);
  };

  // Handle passkey login
  const handlePasskeyLogin = async () => {
    setError('');
    setPasskeyLoading(true);

    try {
      const result = await authenticateWithPasskey(undefined, false);

      if (result.success && result.accessToken && result.refreshToken && result.user) {
        // Save tokens
        localStorage.setItem('accessToken', result.accessToken);
        localStorage.setItem('refreshToken', result.refreshToken);

        // Instead of reload, use router.push with window.location
        // This ensures the redirect happens before any page reload
        window.location.href = redirectUrl;
      } else {
        setError('Autentificare eșuată');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eroare la autentificare cu passkey');
    } finally {
      setPasskeyLoading(false);
    }
  };

  return (
    <PublicPageLayout showHomeLink>
      <main className="mx-auto grid max-w-6xl gap-8 px-5 py-8 sm:px-8 sm:py-12 lg:grid-cols-2 lg:items-center lg:gap-14">
        <section className="order-2 lg:order-1" aria-labelledby="welcome-heading">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand-ink">Intră în cont</p>
          <h1 id="welcome-heading" className="font-display mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Bine ai revenit!
          </h1>
          <AccentRule className="mt-4" />
          <p className="mt-4 max-w-lg leading-7 text-slate-600">
            Autentifică-te pentru a accesa serviciile destinate membrilor. Pentru cererile publice, nu ai nevoie de cont.
          </p>

          <div className="mt-9">
            <PublicRequestsSection
              variant="compact"
              description="Alege formularul potrivit."
              showAccountClaim={false}
            />
          </div>
        </section>

        <section className="order-1 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-9 lg:order-2" aria-labelledby="login-heading">
          <div className="mb-8">
            <h2 id="login-heading" className="text-2xl font-bold tracking-tight text-slate-950">Autentificare</h2>
            <p className="mt-2 text-sm text-slate-600">Introdu datele contului tău pentru a continua.</p>
          </div>

          {error && (
            <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-2">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete={isConditionalUIAvailable() ? 'username webauthn' : 'username'}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-focus/20 focus:outline-none"
              placeholder="email@example.com"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                Parolă
              </label>
              <Link href="/forgot-password" className="text-sm font-medium text-brand-ink hover:text-brand-deep">
                Ai uitat parola?
              </Link>
            </div>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-focus/20 focus:outline-none"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-brand px-4 py-3 font-semibold text-white transition hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-brand-300"
          >
            {loading ? 'Se autentifică...' : 'Autentificare'}
          </button>
        </form>

        {/* Passkey login option */}
        {isWebAuthnAvailable() && (
          <>
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200"></div>
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="bg-white px-3 text-slate-500">SAU</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePasskeyLogin}
              disabled={passkeyLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100"
            >
              <KeyRound className="h-5 w-5 text-amber-900" aria-hidden="true" />
              {passkeyLoading ? 'Se autentifică...' : 'Continuă cu Passkey'}
            </button>

            {isConditionalUIAvailable() && (
              <p className="mt-2 text-xs text-center text-slate-500">
                Passkey-urile pot apărea și în lista de completare automată la câmpul email.
              </p>
            )}
          </>
        )}

          <div className="mt-7 border-t border-slate-200 pt-5 text-center">
            <Link href="/claim-account" className="text-sm font-semibold text-brand-ink hover:text-brand-deep">
              Ești membru și nu ai încă un cont? Activează-l aici.
            </Link>
          </div>
        </section>
      </main>

      {/* First-login passkey prompt modal */}
      {showPasskeyPrompt && (
        <FirstLoginPasskeyPrompt
          userEmail={email}
          onClose={handlePasskeyPromptClose}
          onSkip={handlePasskeyPromptSkip}
        />
      )}
    </PublicPageLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand mx-auto"></div>
          <p className="mt-4 text-slate-600">Se încarcă...</p>
        </div>
      </div>
    }>
      <LoginForm />
    </Suspense>
  );
}
