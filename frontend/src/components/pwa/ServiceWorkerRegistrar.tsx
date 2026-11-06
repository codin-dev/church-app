'use client';

import { useEffect } from 'react';
import { startInstallPromptCapture } from '@/lib/pwa/installPrompt';

// Listen as soon as this chunk loads: the install event can fire before React effects run.
startInstallPromptCapture();

/** Registers the service worker (offline page + push notifications). Renders nothing. */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // The app works the same without it; only offline page and notifications are lost.
    });
  }, []);

  return null;
}
