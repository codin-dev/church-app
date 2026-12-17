'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

const PROVIDER_OPTIONS = [
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'google', label: 'Google' },
];

const MODEL_PLACEHOLDERS: Record<string, string> = {
  anthropic: 'claude-sonnet-4-5-20250514',
  openai: 'gpt-4o',
  google: 'gemini-2.0-flash',
};

export default function AISettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiKeySaved, setApiKeySaved] = useState(false);
  const [formData, setFormData] = useState({
    ai_provider: 'anthropic',
    ai_model: '',
    ai_api_key: '',
  });

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const response = await api.get<any>('/settings');
      if (response.success && response.data) {
        setFormData({
          ai_provider: response.data.ai_provider || 'anthropic',
          ai_model: response.data.ai_model || '',
          ai_api_key: '',
        });
        setApiKeySaved(response.data.ai_api_key_set === true);
      }
    } catch (error) {
      console.error('Failed to load AI settings:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    try {
      const response = await api.put('/settings', formData);
      if (response.success) {
        if (formData.ai_api_key.trim()) {
          setApiKeySaved(true);
          setFormData((prev) => ({ ...prev, ai_api_key: '' }));
        }
        notify.success('Setările AI au fost salvate cu succes!');
      }
    } catch (error) {
      notify.error('Eroare la salvarea setărilor AI');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link href="/dashboard/settings" className="text-brand-ink hover:underline">
          &larr; Inapoi la Setari
        </Link>
      </div>

      <h1 className="font-display text-3xl font-semibold text-ink mb-2 tracking-tight">Configurare AI</h1>
      <p className="text-slate-600 mb-6">
        Configurati provider-ul, modelul si cheia API pentru asistentul AI
      </p>

      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="ai-ai-provider" className="block text-sm font-semibold text-slate-800 mb-2">
              Provider AI *
            </label>
            <select id="ai-ai-provider"
              name="ai_provider"
              value={formData.ai_provider}
              onChange={handleChange}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            >
              {PROVIDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ai-ai-model" className="block text-sm font-semibold text-slate-800 mb-2">
              Model AI
            </label>
            <input id="ai-ai-model"
              type="text"
              name="ai_model"
              value={formData.ai_model}
              onChange={handleChange}
              placeholder={MODEL_PLACEHOLDERS[formData.ai_provider] || ''}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            />
            <p className="mt-1 text-sm text-slate-500">
              Lasati gol pentru a folosi modelul implicit: {MODEL_PLACEHOLDERS[formData.ai_provider]}
            </p>
          </div>

          <div>
            <label htmlFor="ai-ai-api-key" className="block text-sm font-semibold text-slate-800 mb-2">
              Cheie API{apiKeySaved ? '' : ' *'}
            </label>
            <div className="relative">
              <input id="ai-ai-api-key"
                type={showApiKey ? 'text' : 'password'}
                name="ai_api_key"
                value={formData.ai_api_key}
                onChange={handleChange}
                placeholder={apiKeySaved ? 'Cheia este salvată' : ''}
                autoComplete="off"
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 pr-12 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-500 hover:text-slate-700"
              >
                {showApiKey ? '\u{1F648}' : '\u{1F441}\uFE0F'}
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {apiKeySaved
                ? 'O cheie este salvată. Lăsați câmpul gol ca să o păstrați sau scrieți o cheie nouă ca s-o înlocuiți.'
                : 'Cheia API pentru provider-ul selectat'}
            </p>
          </div>

          <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
            <h3 className="font-semibold text-brand-ink mb-2">Informatii</h3>
            <ul className="text-sm text-brand-ink space-y-1">
              <li>Cheia API nu mai este afișată după salvare</li>
              <li>Asigurati-va ca aveti credit disponibil la provider-ul selectat</li>
              <li>Modelul poate fi schimbat oricand fara a afecta datele existente</li>
            </ul>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-brand text-white py-3 px-6 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300"
          >
            {saving ? 'Se salveaza...' : 'Salveaza Setari AI'}
          </button>
        </form>
      </div>
    </div>
  );
}
