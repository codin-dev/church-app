import { useState } from 'react';
import type { Level, ZoneDef } from '@/lib/api/access';
import { LEVEL_LABELS, applyZoneSelection, zoneOwnedPermissions, zoneStateFor } from '@/lib/access';

interface Props {
  zone: ZoneDef;
  permissions: string[];
  descriptions: Record<string, string>;
  onChange: (permissions: string[]) => void;
}

const LEVELS: Exclude<Level, 'none'>[] = ['view', 'edit', 'full'];

/** One area of the app: how much access the role gives there, plus approval and the detailed checkboxes. */
export default function ZoneRow({ zone, permissions, descriptions, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const state = zoneStateFor(zone, new Set(permissions));
  const levels: Level[] = ['none', ...LEVELS.filter(l => zone.levels[l])];
  const labelId = `zone-${zone.key}-label`;

  const togglePermission = (permission: string, on: boolean) =>
    onChange(on ? [...permissions, permission] : permissions.filter(p => p !== permission));

  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="flex min-w-[12rem] flex-1 flex-wrap items-center gap-2">
          <span id={labelId} className="font-medium text-ink">{zone.label}</span>
          {state.custom && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">personalizat</span>
          )}
          {zone.approve && (
            <button
              type="button"
              aria-pressed={state.canApprove}
              onClick={() => onChange(applyZoneSelection(permissions, zone, state.level, !state.canApprove))}
              className={`rounded-full border px-2.5 py-0.5 text-sm ${state.canApprove
                ? 'border-emerald-300 bg-emerald-100 font-semibold text-emerald-800'
                : 'border-dashed border-slate-400 text-slate-700 hover:bg-slate-50'}`}
            >
              + {zone.approveLabel ?? 'poate aproba'}
            </button>
          )}
        </div>
        <div role="radiogroup" aria-labelledby={labelId} className="flex flex-none overflow-hidden rounded-xl border border-line-strong">
          {levels.map(level => {
            const on = state.level === level;
            return (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(applyZoneSelection(permissions, zone, level, state.canApprove))}
                className={`min-h-10 border-l border-line px-3 text-sm font-semibold first:border-l-0 ${on
                  ? level === 'none' ? 'bg-slate-100 text-slate-800' : 'bg-brand text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50'}`}
              >
                {LEVEL_LABELS[level]}
              </button>
            );
          })}
        </div>
      </div>
      <div className="px-4 pb-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="text-sm font-semibold text-slate-500 hover:underline">
          {open ? '▾' : '▸'} Detalii
        </button>
        {open && (
          <div className="mt-1 flex flex-col gap-1 pb-2 pl-4">
            {zoneOwnedPermissions(zone).map(permission => (
              <label key={permission} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={permissions.includes(permission)}
                  onChange={e => togglePermission(permission, e.target.checked)}
                  className="h-4 w-4"
                />
                {descriptions[permission] ?? permission}
              </label>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}
