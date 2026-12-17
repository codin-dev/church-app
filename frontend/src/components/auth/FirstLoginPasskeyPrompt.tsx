'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useWebAuthn } from '@/hooks/useWebAuthn';
import { Ban, CircleCheck, KeyRound, Lock, Smartphone } from 'lucide-react';

interface FirstLoginPasskeyPromptProps {
  userEmail: string;
  onClose: () => void;
  onSkip?: () => void; // Called when modal shouldn't show
}

const PROMPT_DISMISSED_KEY = 'webauthn_first_login_prompt_dismissed';

export default function FirstLoginPasskeyPrompt({ userEmail, onClose, onSkip }: FirstLoginPasskeyPromptProps) {
  const { config, register, listCredentials, isAvailable } = useWebAuthn();
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [shouldShow, setShouldShow] = useState(false);
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    // Wait for config to load before checking
    if (config !== null) {
      checkShouldShow();
    }
  }, [config]);

  const checkShouldShow = async () => {
    setIsChecking(true);
    console.log('🔍 FirstLoginPasskeyPrompt - checkShouldShow started', { config });

    // Don't show if WebAuthn is disabled in settings
    if (!config || !config.enabled || !config.firstLoginPrompt) {
      console.log('❌ WebAuthn disabled or firstLoginPrompt disabled', {
        hasConfig: !!config,
        enabled: config?.enabled,
        firstLoginPrompt: config?.firstLoginPrompt
      });
      setShouldShow(false);
      setIsChecking(false);
      // Auto-redirect since we won't show the modal
      if (onSkip) onSkip();
      else onClose();
      return;
    }

    // Don't show if user dismissed it before
    const dismissed = localStorage.getItem(PROMPT_DISMISSED_KEY);
    if (dismissed === 'true') {
      console.log('❌ User dismissed prompt before');
      setShouldShow(false);
      setIsChecking(false);
      // Auto-redirect since we won't show the modal
      if (onSkip) onSkip();
      else onClose();
      return;
    }

    // Don't show if user already has passkeys
    try {
      const credentials = await listCredentials();
      console.log('📋 User credentials:', credentials.length);
      if (credentials.length > 0) {
        console.log('❌ User already has passkeys');
        setShouldShow(false);
        setIsChecking(false);
        // Auto-redirect since we won't show the modal
        if (onSkip) onSkip();
        else onClose();
        return;
      }
    } catch (error) {
      console.error('❌ Failed to check existing passkeys:', error);
      // On error, don't show modal and redirect
      setShouldShow(false);
      setIsChecking(false);
      if (onSkip) onSkip();
      else onClose();
      return;
    }

    // All checks passed - show the modal!
    console.log('✅ All checks passed - showing modal!');
    setShouldShow(true);
    setIsChecking(false);
  };

  const handleSetupNow = async () => {
    setIsEnrolling(true);
    try {
      await register('Primul meu Passkey');
      // Success - close the modal
      localStorage.setItem(PROMPT_DISMISSED_KEY, 'true');
      onClose();
    } catch (error: any) {
      console.error('Passkey enrollment failed:', error);
      notify.error(error.message || 'Nu am putut configura cheia de acces. Încearcă din nou din profil.');
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleMaybeLater = () => {
    localStorage.setItem(PROMPT_DISMISSED_KEY, 'true');
    onClose();
  };

  if (!shouldShow) {
    return null;
  }

  return (
    <Dialog onDismiss={handleMaybeLater} busy={isEnrolling}>
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 animate-fadeIn">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-ink"><KeyRound className="h-7 w-7" aria-hidden="true" /></div>
          <h2 className="text-2xl font-bold text-slate-900 mb-2">
            Configurează Autentificarea Fără Parolă
          </h2>
          <p className="text-slate-600">
            Folosește biometria (Touch ID, Face ID) sau telefonul tău pentru a te autentifica rapid și sigur
          </p>
        </div>

        {/* Benefits */}
        <div className="bg-brand-50 rounded-lg p-4 mb-6">
          <p className="font-semibold text-brand-ink mb-2">Avantaje Passkeys:</p>
          <ul className="space-y-2 text-sm text-brand-ink">
            <li className="flex items-start">
              <span className="mr-2"><CircleCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /></span>
              <span>Mai rapid - fără tastarea parolei</span>
            </li>
            <li className="flex items-start">
              <span className="mr-2"><Lock className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /></span>
              <span>Mai sigur - rezistent la phishing</span>
            </li>
            <li className="flex items-start">
              <span className="mr-2"><Ban className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /></span>
              <span>Fără parole de reținut</span>
            </li>
            <li className="flex items-start">
              <span className="mr-2"><Smartphone className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /></span>
              <span>Funcționează pe toate dispozitivele</span>
            </li>
          </ul>
        </div>

        {/* Actions */}
        <div data-actions className="space-y-3">
          <button
            data-dismiss
            disabled={isEnrolling}
            className="w-full bg-surface border border-line-strong text-slate-800 py-3 px-6 rounded-xl font-semibold hover:bg-slate-50 disabled:bg-slate-50 transition"
          >
            Mai târziu
          </button>

          <button
            onClick={handleSetupNow}
            disabled={isEnrolling}
            className="w-full bg-brand text-white py-3 px-6 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300 transition"
          >
            {isEnrolling ? (
              <span className="flex items-center justify-center">
                <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Se configurează...
              </span>
            ) : (
              'Configurează Acum'
            )}
          </button>
        </div>

        {/* Info */}
        <p className="text-xs text-slate-500 text-center mt-4">
          Poți adăuga oricând o cheie de acces din profil.
        </p>
      </div>
    </Dialog>
  );
}
