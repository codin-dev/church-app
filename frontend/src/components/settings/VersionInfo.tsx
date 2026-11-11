'use client';

import { useEffect, useState } from 'react';
import { getVersion } from '@/lib/api/system';

/** Shows the installed app version in small muted text; renders nothing when it cannot be read. */
export default function VersionInfo() {
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    getVersion().then(setVersion).catch(() => setVersion(null));
  }, []);

  if (!version) return null;
  return <p className="text-xs text-gray-500 text-center pt-2">Versiunea {version}</p>;
}
