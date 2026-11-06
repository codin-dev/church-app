'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import { api } from '@/lib/api';

function ResetPasswordForm() {
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [validationError, setValidationError] = useState('');
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const tokenParam = searchParams.get('token');
    if (tokenParam) {
      setToken(tokenParam);
    } else {
      setError('Link invalid. Token-ul lipsește.');
    }
  }, [searchParams]);

  const validatePassword = (password: string): string | null => {
    if (password.length < 8) {
      return 'Parola trebuie să aibă minim 8 caractere';
    }
    if (!/[A-Z]/.test(password)) {
      return 'Parola trebuie să conțină cel puțin o literă mare';
    }
    if (!/[0-9]/.test(password)) {
      return 'Parola trebuie să conțină cel puțin o cifră';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setValidationError('');

    // Validate passwords match
    if (newPassword !== confirmPassword) {
      setValidationError('Parolele nu se potrivesc');
      return;
    }

    // Validate password strength
    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      setValidationError(passwordError);
      return;
    }

    setLoading(true);

    try {
      const response = await api.post('/auth/reset-password', {
        token,
        newPassword,
      });

      if (response.success) {
        setSuccess(true);
        // Redirect to login after 3 seconds
        setTimeout(() => {
          router.push('/login');
        }, 3000);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Eroare la resetarea parolei');
    } finally {
      setLoading(false);
    }
  };

  if (!token && !error) {
    return (
      <PublicPageLayout showHomeLink><main className="flex justify-center px-5 py-10 sm:py-16">
        <div className="max-w-md w-full bg-white rounded-3xl border border-line shadow-sheet p-7 sm:p-9 text-center">
          <p className="text-slate-600">Se încarcă...</p>
        </div>
      </main></PublicPageLayout>
    );
  }

  if (success) {
    return (
      <PublicPageLayout showHomeLink><main className="flex justify-center px-5 py-10 sm:py-16">
        <div className="max-w-md w-full bg-white rounded-3xl border border-line shadow-sheet p-7 sm:p-9">
          <div className="text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-green-100 mb-4">
              <svg className="h-6 w-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Parolă Resetată cu Succes</h1>
            <p className="text-slate-600 mb-6">
              Parola dumneavoastră a fost resetată cu succes. Vă puteți autentifica cu noua parolă.
            </p>
            <p className="text-sm text-slate-500 mb-6">
              Veți fi redirecționat către pagina de autentificare în câteva secunde...
            </p>
            <Link
              href="/login"
              className="inline-block w-full bg-brand text-white py-2 px-4 rounded-xl font-semibold hover:bg-brand-deep transition text-center min-h-12"
            >
              Autentificare Acum
            </Link>
          </div>
        </div>
      </main></PublicPageLayout>
    );
  }

  return (
    <PublicPageLayout showHomeLink><main className="flex justify-center px-5 py-10 sm:py-16">
      <div className="max-w-md w-full bg-white rounded-3xl border border-line shadow-sheet p-7 sm:p-9">
        <div className="text-center mb-8">
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Creează Parolă Nouă</h1>
          <p className="text-slate-600 mt-2">
            Introduceți noua parolă pentru contul dumneavoastră.
          </p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded mb-4">
            {error}
          </div>
        )}

        {validationError && (
          <div className="bg-yellow-50 border border-yellow-200 text-yellow-700 px-4 py-3 rounded mb-4">
            {validationError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="newPassword" className="block text-sm font-semibold text-slate-800 mb-2">
              Parolă Nouă
            </label>
            <input
              id="newPassword"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-transparent focus:outline-none"
              placeholder="••••••••"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-semibold text-slate-800 mb-2">
              Confirmă Parola Nouă
            </label>
            <input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-transparent focus:outline-none"
              placeholder="••••••••"
            />
          </div>

          <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
            <p className="text-sm text-slate-700 font-semibold mb-2">Cerințe parolă:</p>
            <ul className="text-sm text-slate-600 space-y-1">
              <li className="flex items-center">
                <span className={newPassword.length >= 8 ? 'text-green-600' : 'text-slate-400'}>
                  {newPassword.length >= 8 ? '✓' : '○'}
                </span>
                <span className="ml-2">Minim 8 caractere</span>
              </li>
              <li className="flex items-center">
                <span className={/[A-Z]/.test(newPassword) ? 'text-green-600' : 'text-slate-400'}>
                  {/[A-Z]/.test(newPassword) ? '✓' : '○'}
                </span>
                <span className="ml-2">Cel puțin o literă mare</span>
              </li>
              <li className="flex items-center">
                <span className={/[0-9]/.test(newPassword) ? 'text-green-600' : 'text-slate-400'}>
                  {/[0-9]/.test(newPassword) ? '✓' : '○'}
                </span>
                <span className="ml-2">Cel puțin o cifră</span>
              </li>
            </ul>
          </div>

          <button
            type="submit"
            disabled={loading || !token}
            className="w-full bg-brand text-white py-2 px-4 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300 transition min-h-12"
          >
            {loading ? 'Se resetează...' : 'Resetează Parola'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link href="/login" className="text-brand-ink hover:text-brand-deep font-semibold">
            ← Înapoi la Autentificare
          </Link>
        </div>
      </div>
    </main></PublicPageLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <PublicPageLayout showHomeLink><main className="flex justify-center px-5 py-10 sm:py-16">
        <div className="max-w-md w-full bg-white rounded-3xl border border-line shadow-sheet p-7 sm:p-9 text-center">
          <p className="text-slate-600">Se încarcă...</p>
        </div>
      </main></PublicPageLayout>
    }>
      <ResetPasswordForm />
    </Suspense>
  );
}
