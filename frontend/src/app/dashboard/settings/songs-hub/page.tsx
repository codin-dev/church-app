'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { connectSongsHub, disconnectSongsHub, getSongsHubStatus } from '@/lib/api/songsHub';
import {
  CONFIRM_DISCONNECT,
  CONNECT_ERROR,
  LOAD_ERROR,
  describeStatus,
  interpretConnectReply,
  interpretStatusReply,
  type HubStatus,
} from '@/lib/songsHubSettings';

export default function SongsHubSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<HubStatus | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getSongsHubStatus()
      .then((reply) => {
        const state = interpretStatusReply(reply);
        if (state.kind === 'ready') setStatus(state.status);
        else if (state.kind === 'unavailable') setUnavailable(true);
        else setError(state.message);
      })
      .catch(() => setError(LOAD_ERROR))
      .finally(() => setLoading(false));
  }, []);

  const run = async (call: () => ReturnType<typeof connectSongsHub>) => {
    setBusy(true);
    setError('');
    try {
      const outcome = interpretConnectReply(await call());
      if (outcome.ok) {
        setStatus(outcome.status);
        setCode('');
      } else {
        setError(outcome.message);
      }
    } catch {
      setError(CONNECT_ERROR);
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim()) run(() => connectSongsHub(code.trim()));
  };

  const handleDisconnect = () => {
    if (window.confirm(CONFIRM_DISCONNECT)) run(disconnectSongsHub);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  const view = status ? describeStatus(status) : null;

  return (
    <div>
      <div className="mb-6">
        <Link href="/dashboard/settings" className="text-brand-ink hover:underline">
          &larr; Înapoi la Setări
        </Link>
      </div>

      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Bibliotecă de cântări</h1>

      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line max-w-2xl">
        {unavailable && <p className="text-lg text-slate-700">Această funcție nu este activată.</p>}

        {view?.connectedLabel && (
          <div className="space-y-4">
            <p className="text-xl font-semibold text-slate-900">{view.connectedLabel}</p>
            {view.connectedSince && <p className="text-lg text-slate-700">{view.connectedSince}</p>}
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={busy}
              className="bg-red-600 text-white py-3 px-6 rounded-xl text-lg font-semibold hover:bg-red-700 disabled:opacity-60"
            >
              {busy ? 'Se deconectează...' : 'Deconectează'}
            </button>
          </div>
        )}

        {view?.showCodeField && (
          <form onSubmit={handleConnect} className="space-y-4">
            <div>
              <label htmlFor="songs-hub-code" className="block text-lg font-semibold text-slate-800 mb-2">
                Cod de conectare
              </label>
              <input
                id="songs-hub-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="off"
                aria-describedby="songs-hub-help"
                className="w-full px-4 py-3 text-lg border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
              <p id="songs-hub-help" className="mt-2 text-base text-slate-600">
                Codul îl primești de la administratorul bibliotecii de cântări.
              </p>
            </div>
            <button
              type="submit"
              disabled={busy || !code.trim()}
              className="bg-brand text-white py-3 px-6 rounded-xl text-lg font-semibold hover:bg-brand-deep disabled:bg-brand-300"
            >
              {busy ? 'Se conectează...' : 'Conectează'}
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-base font-semibold text-red-800">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
