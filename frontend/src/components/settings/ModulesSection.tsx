'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { refreshChurchIdentity } from '@/hooks/useChurchIdentity';
import { MODULE_KEYS, MODULE_LABELS, parseDisabledModules, type ModuleKey } from '@/lib/modules';

/** Reads the stored `disabled_modules` setting (a JSON list); anything malformed means nothing is off. */
export function disabledModulesFromSetting(value: unknown): ModuleKey[] {
  if (typeof value !== 'string' || !value) return [];
  try {
    return parseDisabledModules(JSON.parse(value));
  } catch {
    return [];
  }
}

type ModulesSectionProps = {
  /** The stored value of the `disabled_modules` setting. */
  stored: unknown;
  /** The wizard saves the switches itself on its Continue button: it hears every change and the section hides its own save button. */
  onChange?: (disabled: ModuleKey[]) => void;
};

/** One switch per module. Switching one off hides it and refuses its requests, but never deletes its data. */
export default function ModulesSection({ stored, onChange }: ModulesSectionProps) {
  const [disabled, setDisabled] = useState<ModuleKey[]>(() => disabledModulesFromSetting(stored));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => setDisabled(disabledModulesFromSetting(stored)), [stored]);

  const toggle = (key: ModuleKey, on: boolean) => {
    setMessage(null);
    const next = on ? disabled.filter(item => item !== key) : [...disabled, key];
    setDisabled(next);
    onChange?.(next);
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const response = await api.put('/settings', { disabled_modules: JSON.stringify(MODULE_KEYS.filter(key => disabled.includes(key))) });
      if (!response.success) throw new Error(response.message);
      refreshChurchIdentity();
      setMessage({ kind: 'ok', text: 'Modulele au fost salvate.' });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error && error.message ? error.message : 'Modulele nu au putut fi salvate.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="border-t pt-6" aria-labelledby="settings-modules-heading">
      <h3 id="settings-modules-heading" className="text-lg font-semibold text-slate-900 mb-2">Module active</h3>
      <p className="text-sm text-slate-600 mb-4">
        Opriți ce biserica dumneavoastră nu folosește. Un modul oprit dispare din meniu și din paginile publice.
        Datele nu se pierd: dacă îl porniți din nou, găsiți totul la locul lui.
      </p>
      <ul className="space-y-3">
        {MODULE_KEYS.map(key => {
          const on = !disabled.includes(key);
          const id = `settings-module-${key}`;
          return (
            <li key={key} className="flex items-start gap-3 rounded-xl border border-line p-4">
              <input
                id={id}
                type="checkbox"
                role="switch"
                checked={on}
                onChange={event => toggle(key, event.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-brand"
              />
              <label htmlFor={id} className="min-w-0 cursor-pointer">
                <span className="block font-semibold text-slate-900">{MODULE_LABELS[key].title}</span>
                <span className="block text-sm text-slate-600">{MODULE_LABELS[key].description}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm font-semibold ${message.kind === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-brand-200 bg-brand-50 text-brand-ink'}`}>
          {message.text}
        </p>
      )}
      {!onChange && <button type="button" onClick={() => void save()} disabled={saving}
        className="mt-4 w-full bg-brand text-white py-3 px-6 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300">
        {saving ? 'Se salvează...' : 'Salvează modulele'}
      </button>}
    </section>
  );
}
