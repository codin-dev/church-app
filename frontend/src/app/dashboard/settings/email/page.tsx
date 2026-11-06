'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { emailSettingsApi, EmailSettings } from '@/lib/emailSettingsApi';

interface EmailForm {
  host: string;
  port: string;
  secure: boolean;
  username: string;
  appPassword: string;
  senderName: string;
  senderEmail: string;
}

const DEFAULT_FORM: EmailForm = {
  host: 'smtp.gmail.com',
  port: '587',
  secure: false,
  username: '',
  appPassword: '',
  senderName: '',
  senderEmail: '',
};

export default function EmailSettingsPage() {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [testRecipient, setTestRecipient] = useState('');
  const [hasPassword, setHasPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    emailSettingsApi.get()
      .then(response => {
        if (!response.data) return;
        const settings: EmailSettings = response.data;
        setForm({
          host: settings.host,
          port: String(settings.port),
          secure: settings.secure,
          username: settings.username,
          appPassword: '',
          senderName: settings.senderName,
          senderEmail: settings.senderEmail,
        });
        setHasPassword(settings.appPasswordConfigured);
      })
      .catch(error => setFeedback({ type: 'error', text: error.message || 'Setările email nu au putut fi încărcate.' }))
      .finally(() => setLoading(false));
  }, []);

  const update = (key: keyof EmailForm, value: string | boolean) => {
    setForm(previous => ({ ...previous, [key]: value }));
    setFeedback(null);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const response = await emailSettingsApi.save({
        ...form,
        port: Number(form.port),
        appPassword: form.appPassword || undefined,
      });
      setHasPassword(response.data?.appPasswordConfigured || hasPassword);
      setForm(previous => ({ ...previous, appPassword: '' }));
      setFeedback({ type: 'success', text: 'Setările Gmail au fost salvate în siguranță.' });
    } catch (error: any) {
      setFeedback({ type: 'error', text: error.message || 'Setările nu au putut fi salvate.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const response = await emailSettingsApi.test(testRecipient);
      setFeedback({ type: 'success', text: response.message || 'Mesajul de test a fost trimis.' });
    } catch (error: any) {
      setFeedback({ type: 'error', text: error.message || 'Testul Gmail a eșuat. Verificați setările.' });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return <div className="flex h-64 items-center justify-center" role="status">Se încarcă setările Gmail…</div>;
  }

  return (
    <main className="mx-auto max-w-3xl">
      <Link href="/dashboard/settings" className="text-sm font-medium text-brand-ink hover:underline">
        ← Înapoi la setări
      </Link>
      <div className="mb-6 mt-4">
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Configurare Gmail</h1>
        <p className="mt-2 text-slate-600">
          Aceste setări sunt folosite pentru resetarea parolei, notificări și comunicarea în masă.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6 rounded-xl bg-white p-6 shadow">
        <section aria-labelledby="gmail-account-heading">
          <h2 id="gmail-account-heading" className="text-lg font-semibold text-slate-900">Cont și conexiune</h2>
          <p className="mt-1 text-sm text-slate-600">
            Folosiți o parolă de aplicație Google, nu parola normală a contului. Contul Google trebuie să aibă verificarea în doi pași activată.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-800">
              Server SMTP
              <input required maxLength={255} value={form.host} onChange={event => update('host', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" autoComplete="off" />
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Port
              <input required type="number" min="1" max="65535" value={form.port} onChange={event => update('port', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">
              Adresa contului Gmail
              <input required type="email" value={form.username} onChange={event => update('username', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" autoComplete="username" />
            </label>
            <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">
              Parolă de aplicație Gmail
              <span className="mt-1 flex">
                <input
                  required={!hasPassword}
                  type={showPassword ? 'text' : 'password'}
                  value={form.appPassword}
                  onChange={event => update('appPassword', event.target.value)}
                  placeholder={hasPassword ? 'Configurată — lăsați necompletat pentru a o păstra' : 'Introduceți parola de aplicație'}
                  className="min-w-0 flex-1 rounded-l-lg border border-slate-300 px-3 py-2"
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShowPassword(value => !value)} className="rounded-r-lg border border-l-0 border-slate-300 px-3 text-sm hover:bg-slate-50">
                  {showPassword ? 'Ascunde' : 'Afișează'}
                </button>
              </span>
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Secretul este criptat înainte de stocare și nu este returnat de API.
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
              <input type="checkbox" checked={form.secure} onChange={event => update('secure', event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-ink" />
              TLS implicit (de regulă activat pentru portul 465; dezactivat pentru STARTTLS pe 587)
            </label>
          </div>
        </section>

        <section aria-labelledby="sender-heading" className="border-t pt-5">
          <h2 id="sender-heading" className="text-lg font-semibold text-slate-900">Identitatea expeditorului</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-800">
              Nume afișat
              <input required maxLength={255} value={form.senderName} onChange={event => update('senderName', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" autoComplete="organization" />
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Adresă expeditor
              <input required type="email" value={form.senderEmail} onChange={event => update('senderEmail', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" autoComplete="email" />
            </label>
          </div>
          <p className="mt-2 text-xs text-slate-500">Gmail poate permite trimiterea doar de la adresa contului autentificat sau de la o adresă configurată ca alias.</p>
        </section>

        {feedback && (
          <div role="status" aria-live="polite" className={`rounded-lg border p-3 text-sm ${feedback.type === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
            {feedback.text}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="submit" disabled={saving} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-60 min-h-12">
            {saving ? 'Se salvează…' : 'Salvează setările'}
          </button>
        </div>
      </form>

      <section className="mt-6 rounded-xl border border-brand-200 bg-brand-50 p-6" aria-labelledby="test-email-heading">
        <h2 id="test-email-heading" className="text-lg font-semibold text-brand-deep">Testați livrarea</h2>
        <p className="mt-1 text-sm text-brand-ink">Salvați setările înainte de test. Vom verifica autentificarea și vom trimite un email de test.</p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="test-recipient">Adresa care primește emailul de test</label>
          <input id="test-recipient" type="email" required value={testRecipient} onChange={event => setTestRecipient(event.target.value)} placeholder="Adresa pentru test" className="min-w-0 flex-1 rounded-lg border border-brand-200 bg-white px-3 py-2" />
          <button type="button" onClick={handleTest} disabled={testing || !hasPassword || !testRecipient} className="rounded-xl border border-brand px-5 py-2.5 font-semibold text-brand-ink hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50 min-h-12">
            {testing ? 'Se testează…' : 'Trimite email de test'}
          </button>
        </div>
      </section>
    </main>
  );
}
