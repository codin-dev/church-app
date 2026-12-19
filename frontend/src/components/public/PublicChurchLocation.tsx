'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { API_BASE } from '@/lib/apiBase';
import type { Point } from '@/app/dashboard/community-map/address-quality/quality';

const ChurchMap = dynamic(() => import('@/app/dashboard/community-map/address-quality/PinMap').then(module => module.PinPickerMap), {
  ssr: false,
  loading: () => <div role="status" className="grid h-64 place-items-center text-ink-soft">Se încarcă harta…</div>,
});

type Location = { address: string; locality: string; pin: Point | null };

export default function PublicChurchLocation() {
  const [location, setLocation] = useState<Location | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/public/church/location`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => { if (response.ok) setLocation((await response.json()).data); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!location?.address) return null;
  const { address, locality, pin } = location;
  const directions = pin && new URLSearchParams({ api: '1', destination: `${pin.latitude},${pin.longitude}` });
  return (
    <section aria-labelledby="church-location-heading" className="mt-10 rounded-3xl border border-line bg-white p-6 sm:p-8">
      <div className={pin ? 'grid gap-6 md:grid-cols-[1fr_2fr] md:items-center' : ''}>
        <div>
          <h2 id="church-location-heading" className="font-display text-2xl font-semibold text-slate-950">Unde ne găsești</h2>
          <address className="mt-3 whitespace-pre-line break-words leading-7 text-slate-600 not-italic">
            {address}{locality && <><br/>{locality}</>}
          </address>
          {directions && <a className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-brand-deep px-4 font-semibold text-white"
            href={`https://www.google.com/maps/dir/?${directions}`} target="_blank" rel="noopener noreferrer">Obține indicații</a>}
        </div>
        {pin && <ChurchMap center={pin} zoom={17} point={pin} label="Harta locației bisericii" markerLabel="Poziția bisericii"/>}
      </div>
    </section>
  );
}
