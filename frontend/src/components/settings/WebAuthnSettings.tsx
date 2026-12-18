import React from 'react';
import { KeyRound, MessageSquare, QrCode, Search, ShieldCheck, Smartphone, TriangleAlert } from 'lucide-react';

interface WebAuthnSettingsProps {
  enabled: boolean;
  platformAuthenticators: boolean;
  hybridAuthenticators: boolean;
  conditionalUI: boolean;
  firstLoginPrompt: boolean;
  userVerification: 'required' | 'preferred' | 'discouraged';
  onChange: (key: string, value: string | boolean) => void;
}

export default function WebAuthnSettings({
  enabled,
  platformAuthenticators,
  hybridAuthenticators,
  conditionalUI,
  firstLoginPrompt,
  userVerification,
  onChange,
}: WebAuthnSettingsProps) {
  return (
    <div className="border-t pt-6">
      <h3 className="text-lg font-semibold text-slate-900 mb-2"><KeyRound className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Passkeys</h3>
      <p className="text-sm text-slate-600 mb-4">
        Configurează autentificarea fără parolă folosind biometrie sau security keys
      </p>

      {/* Master Toggle */}
      <div className="mb-6 p-4 bg-brand-50 rounded-lg border border-brand-200">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <label className="font-medium text-slate-900 block">Activează Passkeys</label>
            <p className="text-sm text-slate-600 mt-1">
              Permite utilizatorilor să se autentifice fără parolă
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChange('webauthn_enabled', !enabled)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              enabled ? 'switch-on' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full switch-thumb transition-transform ${
                enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Sub-options (only visible when enabled) */}
      {enabled && (
        <div className="ml-4 pl-4 border-l-2 border-slate-300 space-y-4">
          {/* Platform Authenticators */}
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <label className="font-medium text-slate-900 block">
                <Smartphone className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Platform Authenticators
              </label>
              <p className="text-sm text-slate-600 mt-1">
                Touch ID, Face ID, Windows Hello (biometrie pe dispozitiv)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChange('webauthn_platform_authenticators', !platformAuthenticators)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                platformAuthenticators ? 'bg-green-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full switch-thumb transition-transform ${
                  platformAuthenticators ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Hybrid Authenticators */}
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <label className="font-medium text-slate-900 block">
                <QrCode className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Hybrid Authenticators
              </label>
              <p className="text-sm text-slate-600 mt-1">
                Autentificare cu telefonul prin QR code (cross-device)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChange('webauthn_hybrid_authenticators', !hybridAuthenticators)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                hybridAuthenticators ? 'bg-green-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full switch-thumb transition-transform ${
                  hybridAuthenticators ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Conditional UI */}
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <label className="font-medium text-slate-900 block">
                <Search className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Conditional UI (Autofill)
              </label>
              <p className="text-sm text-slate-600 mt-1">
                Afișează passkeys în dropdown la câmpul email (ca la password autofill)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChange('webauthn_conditional_ui', !conditionalUI)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                conditionalUI ? 'bg-green-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full switch-thumb transition-transform ${
                  conditionalUI ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* First Login Prompt */}
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <label className="font-medium text-slate-900 block">
                <MessageSquare className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />First Login Prompt
              </label>
              <p className="text-sm text-slate-600 mt-1">
                Afișează modal pentru configurare passkey după primul login cu parolă
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChange('webauthn_first_login_prompt', !firstLoginPrompt)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                firstLoginPrompt ? 'bg-green-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full switch-thumb transition-transform ${
                  firstLoginPrompt ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* User Verification */}
          <div>
            <label htmlFor="settings-userVerification" className="font-medium text-slate-900 block mb-2">
              <ShieldCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />User Verification
            </label>
            <select id="settings-userVerification"
              value={userVerification}
              onChange={(e) => onChange('webauthn_require_user_verification', e.target.value)}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            >
              <option value="required">Required - Mereu cere biometrie/PIN (cel mai sigur)</option>
              <option value="preferred">Preferred - Cere dacă e disponibil (recomandat)</option>
              <option value="discouraged">Discouraged - Nu cere biometrie, doar posesie device</option>
            </select>
            <p className="text-xs text-slate-500 mt-1">
              Determină dacă utilizatorul trebuie să se verifice (PIN/biometrie) la autentificare
            </p>
          </div>

          {/* Validation Warning */}
          {!platformAuthenticators && !hybridAuthenticators && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm text-yellow-800">
              <TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /><strong>Atenție:</strong> Trebuie să activați cel puțin o metodă de autentificare (Platform SAU Hybrid)
            </div>
          )}
        </div>
      )}

      {/* Info Box */}
      <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm text-slate-700">
        <p className="font-medium mb-2">ℹ️ Ce este WebAuthn?</p>
        <ul className="list-disc list-inside space-y-1 text-xs">
          <li>Standard W3C pentru autentificare fără parolă</li>
          <li>Mult mai sigur decât parolele (rezistent la phishing)</li>
          <li>Datele biometrice rămân DOAR pe dispozitivul utilizatorului</li>
          <li>Suportat de toate browserele moderne (Chrome, Safari, Firefox, Edge)</li>
        </ul>
      </div>
    </div>
  );
}
