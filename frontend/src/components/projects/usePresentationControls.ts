'use client';

import { useCallback, useEffect, useState } from 'react';

const IDLE_MS = 3000;

/**
 * Projector chrome: tracks the Fullscreen API state and whether the pointer has been still for 3 s
 * (the page then hides the cursor and the „Ecran complet” button).
 */
export function usePresentationControls() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement != null);
    onChange();
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    let timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    const onMove = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('pointerdown', onMove);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('pointerdown', onMove);
    };
  }, []);

  const enterFullscreen = useCallback(() => {
    void document.documentElement.requestFullscreen?.().catch(() => {
      // Refused (e.g. not allowed in an embedded frame): the slide still works in the window.
    });
  }, []);

  return { isFullscreen, idle, enterFullscreen };
}
