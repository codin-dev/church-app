'use client';

import { useState } from 'react';
import { LeftTag, personCardClass, personNameClass } from './memberLeft';
import Link from 'next/link';
import { familyApi, FamilyWithRelationships } from '@/lib/familyApi';
import { calculateAge } from '@/lib/dateUtils';

interface SpouseSectionProps {
  family: FamilyWithRelationships;
  canManage: boolean;
  canViewMembers: boolean;
  onRemoveMember: (memberId: number, memberName: string) => void;
  onChooseMember: () => void;
  onChanged: () => void;
}

const inputClass =
  'w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none';

/** The head's spouse: a church member, or only a name when they are not one. */
export default function SpouseSection({
  family, canManage, canViewMembers, onRemoveMember, onChooseMember, onChanged,
}: SpouseSectionProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const head = family.members.find(m => m.relationship_type === 'head');
  const spouseMember = family.members.find(m => m.relationship_type === 'spouse');
  const headId = family.family.head_of_household_id;
  const nonMemberRows = family.relationships.filter(
    r => r.relationship_type === 'spouse' && !r.related_member_id && r.non_member_spouse_name
  );
  const storedName = (nonMemberRows.find(r => r.member_id === headId) ?? nonMemberRows[0])?.non_member_spouse_name ?? '';
  // Families made before the name could be kept here still show the one from the head's record
  const recordName: string = head?.spouse_name?.trim() ?? '';
  const shownName = storedName || recordName;

  const startEditing = () => {
    setDraft(shownName);
    setEditing(true);
  };

  const save = async (name: string) => {
    setSaving(true);
    try {
      await familyApi.updateSpouseName(family.family.id, name.trim());
      setEditing(false);
      onChanged();
    } catch (error: any) {
      alert(error?.response?.data?.message || 'Eroare la salvarea numelui soțului/soției');
    } finally {
      setSaving(false);
    }
  };

  const removeName = () => {
    if (!confirm(`Sigur doriți să ștergeți numele „${storedName}” de la această familie?`)) return;
    save('');
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
      <h2 className="text-xl font-semibold mb-4">Soț/Soție</h2>
      {spouseMember ? (
        <div className={personCardClass(spouseMember, 'bg-pink-50')}>
          <div className="flex justify-between items-start mb-2">
            <div>
              {canViewMembers ? (
                <Link
                  href={`/dashboard/members/${spouseMember.id}`}
                  className={personNameClass(spouseMember, 'text-lg font-medium text-brand-ink hover:text-brand-deep')}
                >
                  {spouseMember.full_name}
                </Link>
              ) : (
                <span className={personNameClass(spouseMember, 'text-lg font-medium text-slate-900')}>{spouseMember.full_name}</span>
              )}
              <div className="mt-1">
                <span className="px-2 py-1 rounded-full text-xs font-medium bg-pink-100 text-pink-800">Soț/Soție</span>
                <LeftTag person={spouseMember} />
              </div>
            </div>
            {canManage && (
              <button
                onClick={() => onRemoveMember(spouseMember.id, spouseMember.full_name)}
                className="text-red-600 hover:text-red-800 text-sm"
              >
                Elimină
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 mt-3 text-sm">
            <div>
              <span className="text-slate-600">Vârstă:</span>{' '}
              <span className="font-medium">{calculateAge(spouseMember.birth_date) ?? '-'} ani</span>
            </div>
            <div>
              <span className="text-slate-600">Email:</span>{' '}
              <span className="font-medium">{spouseMember.email || 'N/A'}</span>
            </div>
            <div>
              <span className="text-slate-600">Telefon:</span>{' '}
              <span className="font-medium">{spouseMember.phone_number || 'N/A'}</span>
            </div>
          </div>
        </div>
      ) : editing ? (
        <form
          onSubmit={(e) => { e.preventDefault(); save(draft); }}
          className="space-y-3"
        >
          <label htmlFor="family-spouseName" className="block text-sm font-semibold text-slate-800">
            Numele soțului/soției, dacă nu este membru al bisericii
          </label>
          <input
            id="family-spouseName"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={255}
            placeholder="ex: Maria Popescu"
            autoFocus
            className={inputClass}
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving || !draft.trim()}
              className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 disabled:cursor-not-allowed min-h-12"
            >
              {saving ? 'Se salvează...' : 'Salvează'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
            >
              Anulează
            </button>
          </div>
        </form>
      ) : shownName ? (
        <div className="bg-pink-50 p-4 rounded-lg">
          <div className="flex justify-between items-start gap-3">
            <div>
              <p className="text-lg font-medium text-slate-900">{shownName}</p>
              <div className="mt-1">
                <span className="px-2 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
                  Nu este membru al bisericii
                </span>
              </div>
              {!storedName && head && (
                <p className="mt-2 text-sm text-slate-600">Din fișa membrului {head.full_name}</p>
              )}
            </div>
            {canManage && (
              <div className="flex gap-3 text-sm">
                <button onClick={startEditing} className="text-brand-ink hover:text-brand-deep">
                  Editează
                </button>
                {storedName && (
                  <button onClick={removeName} disabled={saving} className="text-red-600 hover:text-red-800">
                    Șterge
                  </button>
                )}
              </div>
            )}
          </div>
          {canManage && (
            <button onClick={onChooseMember} className="mt-3 text-sm text-brand-ink hover:text-brand-deep">
              Între timp a devenit membru? Alege din membri
            </button>
          )}
        </div>
      ) : (
        <div className="text-center py-8">
          <p className="text-slate-500 mb-4">Niciun soț/soție adăugat</p>
          {canManage && (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                onClick={onChooseMember}
                className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
              >
                Alege din membri
              </button>
              <button
                onClick={startEditing}
                className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
              >
                Scrie numele (nu este membru)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
