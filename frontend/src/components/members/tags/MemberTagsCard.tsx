'use client';

import { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { TagRef } from '@/types';
import { memberTagApi } from '@/lib/memberTagApi';
import { useAuth } from '@/contexts/AuthContext';
import TagChips from './TagChips';
import TagPicker from './TagPicker';

interface MemberTagsCardProps {
  memberId: number;
  memberName: string;
}

/** «Etichete» on the member record, for the staff; who may edit members can change them. */
export default function MemberTagsCard({ memberId, memberName }: MemberTagsCardProps) {
  const { hasPermission } = useAuth();
  const [tags, setTags] = useState<TagRef[] | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    memberTagApi.forMember(memberId).then(res => setTags(res.data ?? [])).catch(() => setTags([]));
  }, [memberId]);

  if (!hasPermission('view_members')) return null;
  const canEdit = hasPermission('edit_members');

  return (
    <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-semibold">Etichete</h2>
        {canEdit && tags !== null && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-medium text-brand-ink hover:bg-brand-50"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Modifică
          </button>
        )}
      </div>
      {tags === null ? null : tags.length === 0 ? <p className="text-sm text-slate-500">Nicio etichetă</p> : <TagChips tags={tags} />}

      {editing && tags && (
        <TagPicker
          memberId={memberId}
          memberName={memberName}
          initial={tags}
          onClose={() => setEditing(false)}
          onSaved={(saved) => { setTags(saved); setEditing(false); }}
        />
      )}
    </div>
  );
}
