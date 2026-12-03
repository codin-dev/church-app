'use client';

import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { getVersion, type VersionInfoDto } from '@/lib/api/system';

/**
 * Settings card for admins: the installed app version, checked before and after an update and quoted when
 * asking for help. Renders nothing when the version cannot be read.
 */
export default function VersionInfo() {
  const [version, setVersion] = useState<VersionInfoDto | null>(null);

  useEffect(() => {
    getVersion().then(setVersion).catch(() => setVersion(null));
  }, []);

  if (!version) return null;
  return (
    <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
      <h2 className="flex items-center gap-2 text-xl font-semibold text-slate-900 mb-2">
        <Info className="h-5 w-5 text-brand-ink" aria-hidden="true" />Despre aplicație
      </h2>
      <p className="text-lg text-slate-700">
        Versiunea instalată: <span className="font-semibold text-slate-900">{version.version}</span>
      </p>
      {version.latest && (
        <p className="mt-1 text-lg font-semibold text-amber-900">Versiune nouă disponibilă: {version.latest}</p>
      )}
    </div>
  );
}
