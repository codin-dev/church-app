'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LifeBuoy } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getRecoveryKitStatus, RECOVERY_KIT_ANCHOR, RECOVERY_KIT_DOWNLOADED_EVENT } from '@/lib/api/recoveryKit';

/**
 * Reminder for admins while no recovery kit holds the current secrets. Shown only when the server
 * says so: a failed status request shows nothing.
 */
export default function RecoveryKitBanner() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const [needed, setNeeded] = useState(false);

  const check = useCallback(() => {
    getRecoveryKitStatus().then(status => setNeeded(!status.upToDate)).catch(() => setNeeded(false));
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    check();
    window.addEventListener(RECOVERY_KIT_DOWNLOADED_EVENT, check);
    return () => window.removeEventListener(RECOVERY_KIT_DOWNLOADED_EVENT, check);
  }, [isAdmin, check]);

  if (!isAdmin || !needed) return null;
  return (
    <div role="status" className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-lg font-semibold text-amber-900">
        <LifeBuoy className="mt-1 h-5 w-5 shrink-0" aria-hidden="true" />
        Descărcați kitul de recuperare și păstrați-l în afara serverului.
      </p>
      <Link
        href={`/dashboard/settings#${RECOVERY_KIT_ANCHOR}`}
        className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-amber-800 px-5 text-lg font-semibold text-white hover:bg-amber-900"
      >
        Mergi la Setări
      </Link>
    </div>
  );
}
