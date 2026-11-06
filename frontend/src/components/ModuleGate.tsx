'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import PublicPageLayout from '@/components/public/PublicPageLayout';
import { usePathname } from 'next/navigation';
import { useChurchIdentityState } from '@/hooks/useChurchIdentity';
import { MODULE_DISABLED_MESSAGE, moduleForPath, type ModuleKey } from '@/lib/modules';

export function ModuleDisabledMessage({ homeHref }: { homeHref?: string }) {
  return (
    <div role="status" className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <h1 className="font-display text-2xl font-semibold text-slate-900">Modul oprit</h1>
      <p className="mt-3 text-lg leading-7 text-slate-600">{MODULE_DISABLED_MESSAGE}</p>
      {homeHref && (
        <Link href={homeHref} className="mt-6 inline-flex min-h-12 items-center justify-center rounded-xl bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-deep">
          Înapoi
        </Link>
      )}
    </div>
  );
}

type ModuleGateProps = {
  children: ReactNode;
  /** The module to check; when omitted it is taken from the current URL. */
  module?: ModuleKey | null;
  /** Where the "back" button goes; no button when omitted. */
  homeHref?: string;
  /** Public pages show the message inside the public page layout. */
  isPublic?: boolean;
};

/**
 * Shows the page only while its module is on; otherwise explains that the module is off.
 * The server refuses the module's API calls too, so this is the friendly side of that rule.
 */
export default function ModuleGate({ children, module, homeHref, isPublic = false }: ModuleGateProps) {
  const pathname = usePathname();
  const { identity, loaded } = useChurchIdentityState();
  const key = module === undefined ? moduleForPath(pathname || '') : module;

  if (!key) return <>{children}</>;
  if (!loaded) return null; // wait for the settings, so a switched-off page never flashes
  if (identity.disabledModules.includes(key)) {
    const message = <ModuleDisabledMessage homeHref={homeHref} />;
    return isPublic ? <PublicPageLayout showHomeLink><main className="px-5 py-16">{message}</main></PublicPageLayout> : message;
  }
  return <>{children}</>;
}
