'use client';

import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { churchLogoSrc, type ChurchIdentity } from '@/lib/churchIdentity';

type ChurchMarkProps = {
  church: Pick<ChurchIdentity, 'logoVersion'>;
  /** Classes for the tile that holds the mark (background, ring). */
  className?: string;
};

/** The church logo when one was uploaded, otherwise a neutral building icon. Always decorative. */
export default function ChurchMark({ church, className = '' }: ChurchMarkProps) {
  const [failedSrc, setFailedSrc] = useState('');
  const logo = churchLogoSrc(church);
  const src = logo && logo !== failedSrc ? logo : '';
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl ${className}`} aria-hidden="true">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" onError={() => setFailedSrc(logo)} className="h-full w-full object-contain" />
      ) : (
        <Building2 className="h-5 w-5 text-white" />
      )}
    </span>
  );
}
