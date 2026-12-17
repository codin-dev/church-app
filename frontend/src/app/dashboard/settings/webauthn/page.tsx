'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import Link from 'next/link';
import WebAuthnSettings from '@/components/settings/WebAuthnSettings';
import { CircleCheck, Lightbulb, Monitor, QrCode, ShieldCheck, Smartphone, TriangleAlert, User } from 'lucide-react';

export default function WebAuthnSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    webauthn_enabled: 'true',
    webauthn_platform_authenticators: 'true',
    webauthn_hybrid_authenticators: 'true',
    webauthn_conditional_ui: 'true',
    webauthn_first_login_prompt: 'true',
    webauthn_require_user_verification: 'preferred',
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
          webauthn_enabled: response.data.webauthn_enabled || 'true',
          webauthn_platform_authenticators: response.data.webauthn_platform_authenticators || 'true',
          webauthn_hybrid_authenticators: response.data.webauthn_hybrid_authenticators || 'true',
          webauthn_conditional_ui: response.data.webauthn_conditional_ui || 'true',
          webauthn_first_login_prompt: response.data.webauthn_first_login_prompt || 'true',
          webauthn_require_user_verification: response.data.webauthn_require_user_verification || 'preferred',
        });
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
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
        notify.success('Setările WebAuthn au fost salvate cu succes!');
      }
    } catch (error) {
      notify.error('Eroare la salvarea setărilor WebAuthn');
    } finally {
      setSaving(false);
    }
  };

  const handleWebAuthnChange = (key: string, value: string | boolean) => {
    setFormData((prev) => ({
      ...prev,
      [key]: typeof value === 'boolean' ? String(value) : value,
    }));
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
      {/* Header with back link */}
      <div className="mb-6">
        <Link
          href="/dashboard/settings"
          className="text-brand-ink hover:text-brand-deep font-semibold inline-flex items-center gap-2 mb-4"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Înapoi la Setări
        </Link>
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Setări Passkeys</h1>
        <p className="text-slate-600 mt-2">
          Configurează autentificarea fără parolă pentru toți utilizatorii aplicației
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main settings form */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <form onSubmit={handleSubmit} className="space-y-6">
              <WebAuthnSettings
                enabled={formData.webauthn_enabled === 'true'}
                platformAuthenticators={formData.webauthn_platform_authenticators === 'true'}
                hybridAuthenticators={formData.webauthn_hybrid_authenticators === 'true'}
                conditionalUI={formData.webauthn_conditional_ui === 'true'}
                firstLoginPrompt={formData.webauthn_first_login_prompt === 'true'}
                userVerification={formData.webauthn_require_user_verification as 'required' | 'preferred' | 'discouraged'}
                onChange={handleWebAuthnChange}
              />

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-brand text-white py-3 px-6 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300"
              >
                {saving ? 'Se salvează...' : 'Salvează Setări'}
              </button>
            </form>
          </div>
        </div>

        {/* Sidebar info */}
        <div className="space-y-6">
          <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
            <h3 className="font-semibold text-brand-ink mb-2"><Lightbulb className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Despre WebAuthn</h3>
            <ul className="text-sm text-brand-ink space-y-2">
              <li>• Standard W3C pentru autentificare fără parolă</li>
              <li>• Mult mai sigur decât parolele tradiționale</li>
              <li>• Rezistent la phishing și atacuri</li>
              <li>• Datele biometrice rămân pe dispozitiv</li>
            </ul>
          </div>

          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <h3 className="font-semibold text-green-900 mb-2"><CircleCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Metode Suportate</h3>
            <ul className="text-sm text-green-800 space-y-2">
              <li>• <Smartphone className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Touch ID / Face ID (Apple)</li>
              <li>• <Monitor className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Windows Hello (Microsoft)</li>
              <li>• <ShieldCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Security Keys (YubiKey, etc.)</li>
              <li>• <QrCode className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Telefon via QR code</li>
            </ul>
          </div>

          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <h3 className="font-semibold text-yellow-900 mb-2"><TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Important</h3>
            <ul className="text-sm text-yellow-800 space-y-2">
              <li>• Utilizatorii pot avea mai multe passkeys</li>
              <li>• Autentificarea cu parolă rămâne disponibilă</li>
              <li>• Passkeys-urile sunt specifice domeniului</li>
              <li>• Configurați corect RP ID în .env</li>
            </ul>
          </div>

          <Link href="/dashboard/profile">
            <div className="bg-white rounded-2xl shadow-sm p-4 hover:shadow-lg transition cursor-pointer border border-line">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900 mb-1"><User className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Profil Personal</h3>
                  <p className="text-sm text-slate-600">
                    Gestionează propriile passkeys
                  </p>
                </div>
                <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
