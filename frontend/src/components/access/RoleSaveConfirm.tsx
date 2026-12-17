import { Dialog } from '@/components/feedback/Dialog';
import type { ZoneDef } from '@/lib/api/access';
import { LEVEL_LABELS, peopleCount, zoneOwnedPermissions, zoneStateFor } from '@/lib/access';

export interface PermissionChange {
  gained: string[];
  lost: string[];
}

const ORDER = ['none', 'view', 'edit', 'full'];

const describe = (zone: ZoneDef, level: keyof typeof LEVEL_LABELS, approve: boolean) => {
  const parts = [level !== 'none' ? LEVEL_LABELS[level].toLowerCase() : null, approve ? (zone.approveLabel ?? 'poate aproba') : null].filter(Boolean);
  return `${zone.label} — ${parts.join(', ')}`;
};

/** What the people with this role gain and lose, said per zone ("Cântări — complet"). */
export function permissionChange(zones: ZoneDef[], before: string[], after: string[]): PermissionChange {
  const oldSet = new Set(before);
  const newSet = new Set(after);
  const gained: string[] = [];
  const lost: string[] = [];
  for (const zone of zones) {
    const was = zoneStateFor(zone, oldSet);
    const now = zoneStateFor(zone, newSet);
    const up = ORDER.indexOf(now.level) > ORDER.indexOf(was.level);
    const down = ORDER.indexOf(now.level) < ORDER.indexOf(was.level);
    const approveGained = now.canApprove && !was.canApprove;
    const approveLost = was.canApprove && !now.canApprove;
    if (up || approveGained) gained.push(describe(zone, up ? now.level : 'none', approveGained));
    if (down || approveLost) lost.push(describe(zone, down ? was.level : 'none', approveLost));
    if (up || down || approveGained || approveLost) continue;
    // Same level, but single checkboxes changed under "Detalii".
    const owned = zoneOwnedPermissions(zone);
    if (owned.some(p => newSet.has(p) && !oldSet.has(p))) gained.push(`${zone.label} — detalii`);
    if (owned.some(p => oldSet.has(p) && !newSet.has(p))) lost.push(`${zone.label} — detalii`);
  }
  return { gained, lost };
}

interface Props {
  userCount: number;
  change: PermissionChange;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function RoleSaveConfirm({ userCount, change, busy, onConfirm, onCancel }: Props) {
  const who = peopleCount(userCount);
  const will = userCount === 1 ? 'va' : 'vor';
  return (
    <Dialog onDismiss={onCancel} busy={busy}>
      <div className="max-w-md p-6">
        <h2 className="mb-3">Confirmă salvarea</h2>
        {change.gained.length > 0 && <p>{who} {will} primi: {change.gained.join('; ')}</p>}
        {change.lost.length > 0 && <p className="mt-1">{who} {will} pierde: {change.lost.join('; ')}</p>}
        {change.gained.length === 0 && change.lost.length === 0 && <p>Schimbarea privește {who}.</p>}
        <div data-actions className="mt-5 flex flex-wrap gap-3">
          <button type="button" data-dismiss data-initial-focus className="min-h-12 rounded-xl border border-line-strong bg-white px-4 font-semibold text-slate-800">
            Renunță
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className="min-h-12 rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-50">
            Da, salvează
          </button>
        </div>
      </div>
    </Dialog>
  );
}
