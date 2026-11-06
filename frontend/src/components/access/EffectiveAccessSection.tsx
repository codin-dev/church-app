import type { Level, UserDetailDto } from '@/lib/api/access';

const LEVEL_TEXT: Record<Level, string> = { none: '', view: 'vede', edit: 'editează', full: 'acces complet' };

/** What the person can do, by zone, and which role gives it — so you know which role to turn off. */
export default function EffectiveAccessSection({ user }: { user: UserDetailDto }) {
  const adminRole = user.roles.find(r => r.key === 'admin');
  return (
    <section aria-labelledby="user-access-heading">
      <h3 id="user-access-heading" className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Ce poate face</h3>
      {user.isFullAccess ? (
        <p className="rounded-xl bg-red-50 px-3 py-2.5 font-semibold text-red-900">
          Acces complet — prin rolul {adminRole?.displayName ?? 'Administrator'}
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {user.effective.map(zone => (
            <li key={zone.zoneKey} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
              <span className="text-ink">
                <span className="font-semibold">{zone.label}:</span> {LEVEL_TEXT[zone.level]}
                {zone.canApprove && `, ${zone.approveLabel ?? 'aprobă'}`}
              </span>
              <span className="text-sm text-slate-500">din {zone.sources.map(s => s.displayName).join(', ')}</span>
            </li>
          ))}
          <li className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
            <span className="text-ink">Profilul și adeverințele proprii</span>
            <span className="text-sm text-slate-500">oricine</span>
          </li>
        </ul>
      )}
    </section>
  );
}
