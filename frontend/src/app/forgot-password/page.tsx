'use client';

import { useState } from 'react';
import Link from 'next/link';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import { api } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await api.post('/auth/forgot-password', { email });

      if (response.success) {
        setSuccess(true);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Eroare la trimiterea emailului de resetare');
    } finally {
      setLoading(false);
    }
  };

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
            <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Email Trimis</h1>
            <p className="text-slate-600 mb-6">
              Dacă email-ul <span className="font-semibold">{email}</span> există în sistem, veți primi un link de resetare a parolei.
            </p>
            <p className="text-sm text-slate-500 mb-6">
              Verificați folderul de spam dacă nu primiți email-ul în câteva minute.
            </p>
            <Link
              href="/login"
              className="inline-block w-full bg-brand text-white py-2 px-4 rounded-xl font-semibold hover:bg-brand-deep transition text-center min-h-12"
            >
              Înapoi la Autentificare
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
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Resetare Parolă</h1>
          <p className="text-slate-600 mt-2">
            Introduceți adresa de email asociată contului dumneavoastră și vă vom trimite un link pentru resetarea parolei.
          </p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-slate-800 mb-2">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-transparent focus:outline-none"
              placeholder="email@example.com"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-brand text-white py-2 px-4 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300 transition min-h-12"
          >
            {loading ? 'Se trimite...' : 'Trimite Link de Resetare'}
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
