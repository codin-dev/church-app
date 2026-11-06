'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import ChurchMark from '@/components/ChurchMark';
import { setupAdminApi } from '@/lib/setupAdminApi';
import { linkButtonClass } from './Field';
import StepAlert from './StepAlert';
import { NETWORK_MESSAGE } from './useStepRunner';

const MAX_LOGO_MB = 2;

type LogoFieldProps = {
  logoVersion: string;
  /** Called after the logo changed on the server, so the page reads the saved version again. */
  onChanged: () => void;
};

/** The logo is saved the moment it is chosen (it is a file, not a form value). */
export default function LogoField({ logoVersion, onChanged }: LogoFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function change(job: () => ReturnType<typeof setupAdminApi.deleteLogo>, failure: string) {
    setBusy(true);
    setError('');
    try {
      const result = await job();
      if (result.ok) onChanged();
      else setError(result.message || failure);
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  function onFile(file: File) {
    if (file.size > MAX_LOGO_MB * 1024 * 1024) {
      setError(`Imaginea este prea mare. Alege una de cel mult ${MAX_LOGO_MB} MB.`);
      return;
    }
    void change(() => setupAdminApi.uploadLogo(file), 'Sigla nu a putut fi încărcată.');
  }

  return (
    <div>
      <p className="mb-2 text-base font-medium text-stone-800">Sigla bisericii (nu e obligatorie)</p>
      <div className="flex flex-wrap items-center gap-4">
        <ChurchMark church={{ logoVersion }} className={`h-20! w-20! border border-stone-200 ${logoVersion ? 'bg-white' : 'bg-brand'}`} />
        <div className="space-y-2">
          <input
            ref={input} id="setup-logo-file" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
            onChange={event => { const file = event.target.files?.[0]; if (file) onFile(file); }}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => input.current?.click()} className={linkButtonClass}>
              <ImagePlus className="mr-2 h-5 w-5" aria-hidden="true" />
              {logoVersion ? 'Schimbă sigla' : 'Alege sigla'}
            </button>
            {logoVersion && (
              <button type="button" disabled={busy} onClick={() => void change(() => setupAdminApi.deleteLogo(), 'Sigla nu a putut fi ștearsă.')} className={`${linkButtonClass} text-red-700`}>
                <Trash2 className="mr-2 h-5 w-5" aria-hidden="true" />
                Șterge sigla
              </button>
            )}
          </div>
          <p className="text-base text-stone-600">Imagine PNG, JPG sau WebP, de preferat pătrată. Se salvează îndată ce o alegi.</p>
        </div>
      </div>
      <div className="mt-3"><StepAlert message={error} /></div>
    </div>
  );
}
