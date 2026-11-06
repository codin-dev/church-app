import { Building2 } from 'lucide-react';
import { themeCss } from '@/lib/theme';

export type PreviewValues = {
  name: string;
  shortName: string;
  primaryColor: string;
  accentColor: string;
  logoUrl: string;
};

export const EMPTY_PREVIEW: PreviewValues = { name: '', shortName: '', primaryColor: '', accentColor: '', logoUrl: '' };

const SCOPE = 'setup-preview-frame';

/**
 * A small sample of how members will see the church. The colors apply only inside the frame:
 * themeCss validates them and its :root selector is swapped for the frame's class.
 */
export default function SetupPreview({ values }: { values: PreviewValues }) {
  const css = themeCss(values).replace(':root', `.${SCOPE}`);
  return (
    <aside aria-labelledby="preview-heading" className="min-w-0">
      <h2 id="preview-heading" className="font-display text-xl font-semibold text-stone-900">Așa o vor vedea membrii</h2>
      <style>{css}</style>
      <div className={`${SCOPE} mt-3 overflow-hidden rounded-2xl border border-[#e6dcc6] bg-white shadow-sm`}>
        <div className="flex items-center gap-3 border-b border-stone-200 px-4 py-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand" aria-hidden="true">
            {values.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={values.logoUrl} alt="" referrerPolicy="no-referrer" className="h-full w-full object-contain" />
            ) : (
              <Building2 className="h-5 w-5 text-white" />
            )}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-base font-semibold text-stone-900">{values.name || 'Numele bisericii tale'}</span>
            <span className="block truncate text-sm text-stone-500">{values.shortName || 'Portalul bisericii'}</span>
          </span>
        </div>
        <div className="space-y-3 px-4 py-5">
          <p className="font-display text-xl font-semibold text-stone-900">Bine ai venit!</p>
          <span aria-hidden="true" className="block h-1 w-12 rounded-full bg-accent" />
          <p className="text-base text-stone-600">Aici găsești programul, anunțurile și cererile bisericii.</p>
          <span className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 text-base font-semibold text-white">Intră în cont</span>
        </div>
      </div>
    </aside>
  );
}
