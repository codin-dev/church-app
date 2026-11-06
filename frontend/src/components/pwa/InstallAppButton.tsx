'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Download } from 'lucide-react';
import {
  getInstallPrompt,
  isAppleMobile,
  isSamsungInternet,
  isStandaloneDisplay,
  promptInstall,
  subscribeInstallPrompt,
  wasInstalled,
} from '@/lib/pwa/installPrompt';
import { IosInstallDialog } from './IosInstallDialog';
import { SamsungInstallDialog } from './SamsungInstallDialog';

/**
 * "Instalează" button: shown only when the app can be installed and is not open as an installed app.
 * Chrome / Edge / Android get the browser's own dialog; iPhone / iPad get step-by-step instructions;
 * Samsung Internet is sent to Chrome, because newer Android phones block the app it builds.
 */
export function InstallAppButton() {
  const prompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null);
  const installed = useSyncExternalStore(subscribeInstallPrompt, wasInstalled, () => false);
  const [environment, setEnvironment] = useState<{ standalone: boolean; apple: boolean; samsung: boolean } | null>(null);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [showSamsungHelp, setShowSamsungHelp] = useState(false);

  useEffect(() => {
    setEnvironment({ standalone: isStandaloneDisplay(), apple: isAppleMobile(), samsung: isSamsungInternet() });
  }, []);

  if (!environment || environment.standalone || installed) return null;
  if (!prompt && !environment.apple && !environment.samsung) return null;

  const handleClick = () => {
    if (environment.samsung) {
      setShowSamsungHelp(true);
    } else if (prompt) {
      void promptInstall();
    } else {
      setShowIosHelp(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Instalează aplicația"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-3 lg:px-4 text-sm font-semibold text-white hover:bg-brand-deep transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Instalează</span>
      </button>
      {showIosHelp && <IosInstallDialog onClose={() => setShowIosHelp(false)} />}
      {showSamsungHelp && <SamsungInstallDialog onClose={() => setShowSamsungHelp(false)} />}
    </>
  );
}
