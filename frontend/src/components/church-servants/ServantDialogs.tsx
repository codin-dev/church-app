'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { useState } from 'react';
import { EligibleMember } from '@/lib/api/churchServants';
import { ServantType } from '@/lib/api/servantTypes';
import { listFieldClass } from '@/components/ui/ListToolbar';

const primaryClass = 'flex-1 min-h-12 px-4 py-2 rounded-xl bg-brand text-white font-semibold hover:bg-brand-deep disabled:opacity-50';
const secondaryClass = 'flex-1 min-h-12 px-4 py-2 rounded-xl bg-surface border border-line-strong text-slate-800 hover:bg-slate-50';

function ServantDialog({ title, children, onCancel }: { onCancel: () => void; title: string; children: React.ReactNode }) {
  return (
    <Dialog onDismiss={onCancel} label={title} protectChanges>
      <div className="w-full max-w-md rounded-2xl bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold text-ink">{title}</h2>
        {children}
      </div>
    </Dialog>
  );
}

/** Whether a member of this gender may hold the type: the type decides, not the position's name */
const allows = (type: ServantType | undefined, gender: string) => !type?.requiresMale || gender === 'M';

interface PositionSelectProps {
  id: string;
  value: string;
  types: ServantType[];
  onChange: (v: string) => void;
}

function PositionSelect({ id, value, types, onChange }: PositionSelectProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-slate-800">Poziție în biserică</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={listFieldClass}>
        <option value="">Alege poziția</option>
        {types.map((type) => <option key={type.id} value={type.name}>{type.name}</option>)}
      </select>
    </div>
  );
}

interface AddServantDialogProps {
  members: EligibleMember[];
  types: ServantType[];
  onCancel: () => void;
  onSave: (memberId: number, position: string) => void;
}

/** Pick a position, then a member the position allows. */
export function AddServantDialog({ members, types, onCancel, onSave }: AddServantDialogProps) {
  const [memberId, setMemberId] = useState('');
  const [position, setPosition] = useState('');
  const type = types.find((t) => t.name === position);
  const allowed = members.filter((member) => allows(type, member.gender));

  const pickPosition = (value: string) => {
    setPosition(value);
    // A member the new position does not allow is dropped from the choice
    const next = types.find((t) => t.name === value);
    const current = members.find((m) => String(m.id) === memberId);
    if (current && !allows(next, current.gender)) setMemberId('');
  };

  return (
    <ServantDialog onCancel={onCancel} title="Adaugă slujitor">
      <div className="space-y-4">
        <PositionSelect id="servants-newMemberPosition" value={position} types={types} onChange={pickPosition} />
        <div>
          <label htmlFor="servants-newMember" className="mb-2 block text-sm font-semibold text-slate-800">Membru</label>
          <select
            id="servants-newMember" value={memberId} disabled={!position}
            onChange={(e) => setMemberId(e.target.value)} className={listFieldClass}
          >
            <option value="">{position ? 'Alege membrul' : 'Alege întâi poziția'}</option>
            {allowed.map((member) => <option key={member.id} value={member.id}>{member.full_name}</option>)}
          </select>
          {type?.requiresMale && <p className="mt-1 text-sm text-slate-600">Această poziție se dă doar bărbaților.</p>}
        </div>
      </div>
      <div data-actions className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
        <button type="button" data-dismiss className={secondaryClass}>Anulează</button>
        <button type="button" disabled={!memberId || !position} onClick={() => onSave(parseInt(memberId), position)} className={primaryClass}>
          Adaugă
        </button>
      </div>
    </ServantDialog>
  );
}

interface ChangePositionDialogProps {
  name: string;
  gender: string;
  types: ServantType[];
  current: string;
  onCancel: () => void;
  onSave: (position: string) => void;
}

/** Change a servant's position; replaces the old inline ✓ / ✕ editor. */
export function ChangePositionDialog({ name, gender, types, current, onCancel, onSave }: ChangePositionDialogProps) {
  const [position, setPosition] = useState(current);
  // The current position stays in the list even when it would not be offered today
  const offered = types.filter((t) => t.name === current || allows(t, gender));

  return (
    <ServantDialog onCancel={onCancel} title={`Schimbă poziția — ${name}`}>
      <PositionSelect id="servants-editPosition" value={position} types={offered} onChange={setPosition} />
      <div data-actions className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
        <button type="button" data-dismiss className={secondaryClass}>Anulează</button>
        <button type="button" disabled={!position} onClick={() => onSave(position)} className={primaryClass}>Salvează</button>
      </div>
    </ServantDialog>
  );
}
