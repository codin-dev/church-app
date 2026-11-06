'use client';

import { useCallback, useEffect, useState } from 'react';
import { setupAdminApi, type SettingsMap } from '@/lib/setupAdminApi';

/** The settings as the backend has them, so a reload shows what was saved. `settings` is null until the first answer. */
export function useSavedSettings(enabled = true) {
  const [settings, setSettings] = useState<SettingsMap | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      const result = await setupAdminApi.getSettings();
      if (result.ok) {
        setSettings(result.data);
        setError('');
      } else {
        setError(result.message || 'Setările salvate nu au putut fi citite.');
      }
    } catch {
      setError('Setările salvate nu au putut fi citite. Verifică dacă aplicația pornește.');
    }
  }, []);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { settings, error, reload };
}

export function settingText(settings: SettingsMap | null, key: string): string {
  const value = settings?.[key];
  return typeof value === 'string' ? value : '';
}
