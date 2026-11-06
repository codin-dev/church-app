'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import ChurchMark from '@/components/ChurchMark';
import { DEFAULT_ACCENT_COLOR, DEFAULT_PRIMARY_COLOR, isHexColor, safeColor } from '@/lib/theme';

export type BrandingValues = {
  church_short_name: string;
  church_locality: string;
  church_primary_color: string;
  church_accent_color: string;
};

type BrandingSectionProps = {
  values: BrandingValues;
  onChange: (name: keyof BrandingValues, value: string) => void;
  logoVersion: string;
  onLogoVersionChange: (version: string) => void;
};

const inputClass = 'w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none';
const MAX_LOGO_MB = 2;

/** The version the API reports for a logo it just saved or deleted (the `v` of its URL). */
function versionFromLogoUrl(logoUrl: unknown): string {
  if (typeof logoUrl !== 'string' || !logoUrl) return '';
  try {
    return new URL(logoUrl, 'http://placeholder.invalid').searchParams.get('v') || '';
  } catch {
    return '';
  }
}

type ColorFieldProps = {
  id: string;
  label: string;
  hint: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
};

function ColorField({ id, label, hint, value, fallback, onChange }: ColorFieldProps) {
  const shown = safeColor(value, fallback);
  const invalid = value !== '' && !isHexColor(value);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800 mb-2">{label}</label>
      <div className="flex items-center gap-3">
        <input
          type="color"
          aria-label={`${label}: alegeți culoarea`}
          value={shown}
          onChange={event => onChange(event.target.value)}
          className="h-12 w-14 shrink-0 cursor-pointer rounded-xl border border-slate-300 bg-white p-1"
        />
        <input
          id={id}
          type="text"
          value={value}
          onChange={event => onChange(event.target.value.trim())}
          placeholder={fallback}
          maxLength={7}
          spellCheck={false}
          aria-invalid={invalid}
          aria-describedby={`${id}-hint`}
          className={`${inputClass} font-mono`}
        />
        {value !== '' && (
          <button type="button" onClick={() => onChange('')} className="shrink-0 text-sm font-semibold text-brand-ink underline underline-offset-4">
            Implicită
          </button>
        )}
      </div>
      <p id={`${id}-hint`} className={`mt-1 text-sm ${invalid ? 'text-red-700' : 'text-slate-600'}`}>
        {invalid ? 'Scrieți culoarea în forma #rrggbb, de exemplu #334155.' : hint}
      </p>
    </div>
  );
}

export default function BrandingSection({ values, onChange, logoVersion, onLogoVersionChange }: BrandingSectionProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [logoError, setLogoError] = useState('');

  const primary = safeColor(values.church_primary_color, DEFAULT_PRIMARY_COLOR);
  const accent = safeColor(values.church_accent_color, DEFAULT_ACCENT_COLOR);
  const previewName = values.church_short_name.trim() || 'Numele bisericii';

  const uploadLogo = async (file: File) => {
    setLogoError('');
    if (file.size > MAX_LOGO_MB * 1024 * 1024) {
      setLogoError(`Imaginea este prea mare. Alegeți una de cel mult ${MAX_LOGO_MB} MB.`);
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('logo', file);
      const response = await api.upload<{ logoUrl?: string }>('/settings/logo', form);
      onLogoVersionChange(versionFromLogoUrl(response.data?.logoUrl));
    } catch (error) {
      setLogoError(error instanceof Error ? error.message : 'Sigla nu a putut fi încărcată');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const removeLogo = async () => {
    setLogoError('');
    setBusy(true);
    try {
      await api.delete('/settings/logo');
      onLogoVersionChange('');
    } catch (error) {
      setLogoError(error instanceof Error ? error.message : 'Sigla nu a putut fi ștearsă');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="branding-title" className="space-y-6 border-t pt-6">
      <h3 id="branding-title" className="text-lg font-semibold text-slate-900">Aspect și identitate</h3>

      <div>
        <p className="block text-sm font-semibold text-slate-800 mb-2">Siglă</p>
        <div className="flex flex-wrap items-center gap-4">
          <ChurchMark church={{ logoVersion }} className={`h-20! w-20! border border-slate-200 ${logoVersion ? 'bg-white' : 'bg-brand'}`} />
          <div className="space-y-2">
            <input
              ref={fileInput}
              id="settings-logo-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={event => {
                const file = event.target.files?.[0];
                if (file) void uploadLogo(file);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                {logoVersion ? 'Schimbă sigla' : 'Încarcă sigla'}
              </button>
              {logoVersion && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeLogo()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Șterge sigla
                </button>
              )}
            </div>
            <p className="text-sm text-slate-600">Imagine PNG, JPG sau WebP, de preferat pătrată (500 x 500 px). Se schimbă imediat, fără salvare.</p>
          </div>
        </div>
        {logoError && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{logoError}</p>}
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="settings-church-short-name" className="block text-sm font-semibold text-slate-800 mb-2">Nume scurt</label>
          <input
            id="settings-church-short-name"
            type="text"
            value={values.church_short_name}
            onChange={event => onChange('church_short_name', event.target.value)}
            aria-describedby="settings-church-short-name-hint"
            className={inputClass}
          />
          <p id="settings-church-short-name-hint" className="mt-1 text-sm text-slate-600">
            Apare în meniu și pe telefon. Dacă e gol, se folosește numele complet.
          </p>
        </div>
        <div>
          <label htmlFor="settings-church-locality" className="block text-sm font-semibold text-slate-800 mb-2">Localitate</label>
          <input
            id="settings-church-locality"
            type="text"
            value={values.church_locality}
            onChange={event => onChange('church_locality', event.target.value)}
            aria-describedby="settings-church-locality-hint"
            className={inputClass}
          />
          <p id="settings-church-locality-hint" className="mt-1 text-sm text-slate-600">
            Apare în antetul documentelor. Dacă e goală, se folosește adresa.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <ColorField
          id="settings-primary-color"
          label="Culoarea principală"
          hint="Culoarea butoanelor și a meniului. Trebuie să fie destul de închisă ca textul alb să se citească."
          value={values.church_primary_color}
          fallback={DEFAULT_PRIMARY_COLOR}
          onChange={value => onChange('church_primary_color', value)}
        />
        <ColorField
          id="settings-accent-color"
          label="Culoarea de accent"
          hint="Folosită doar pentru mici decorațiuni."
          value={values.church_accent_color}
          fallback={DEFAULT_ACCENT_COLOR}
          onChange={value => onChange('church_accent_color', value)}
        />
      </div>

      <div>
        <p className="block text-sm font-semibold text-slate-800 mb-2">Previzualizare</p>
        <div
          style={{ '--church-primary': primary, '--church-accent': accent } as React.CSSProperties}
          className="overflow-hidden rounded-2xl border border-slate-200"
        >
          <div className="flex items-center gap-3 bg-brand-deep px-5 py-4">
            <ChurchMark church={{ logoVersion }} className={logoVersion ? 'bg-white ring-1 ring-white/15' : 'bg-brand ring-1 ring-white/15'} />
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold leading-tight text-white">{previewName}</p>
              <p className="truncate text-xs text-brand-200">
                {values.church_locality.trim() || 'Localitatea'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 bg-white px-5 py-4">
            <span className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">Buton</span>
            <span className="rounded-xl bg-brand-100 px-4 py-2 text-sm font-semibold text-brand-ink">Etichetă</span>
            <span className="h-1 w-10 rounded-full bg-accent" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  );
}
