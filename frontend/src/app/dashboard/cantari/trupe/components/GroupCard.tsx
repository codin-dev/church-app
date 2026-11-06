import { SingingGroup, SingingGroupMember } from '@/lib/api/singingGroups';

interface GroupCardProps {
  group: SingingGroup;
  onEdit: () => void;
  onDelete: () => void;
  onAddMember: () => void;
  onEditMember: (member: SingingGroupMember) => void;
  onRemoveMember: (memberId: number) => void;
}

function MemberRow({
  member,
  onEdit,
  onRemove,
}: {
  member: SingingGroupMember;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center justify-between py-1.5 px-2 hover:bg-slate-50 rounded group">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm text-slate-800">{member.member_name}</span>
        <span
          className={`text-xs px-1.5 py-0.5 rounded font-medium ${
            member.gender === 'M'
              ? 'bg-brand-50 text-brand-ink'
              : 'bg-pink-50 text-pink-600'
          }`}
        >
          {member.gender}
        </span>
        {member.is_floating && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-700 font-medium">
            Flotant
          </span>
        )}
        {member.service_restriction && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-brand-100 text-brand-ink font-medium">
            {/* Stored values are ASCII service keys; show the Romanian word */}
            Doar {member.service_restriction === 'Dimineata' ? 'Dimineața' : member.service_restriction}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={onEdit}
          className="p-1 text-slate-400 hover:text-brand-ink rounded"
          title="Editează"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
          </svg>
        </button>
        <button
          onClick={onRemove}
          className="p-1 text-slate-400 hover:text-red-600 rounded"
          title="Șterge"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function MemberSection({
  title,
  members,
  onEditMember,
  onRemoveMember,
}: {
  title: string;
  members: SingingGroupMember[];
  onEditMember: (member: SingingGroupMember) => void;
  onRemoveMember: (memberId: number) => void;
}) {
  if (members.length === 0) return null;
  return (
    <div className="mb-2">
      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1 px-2">
        {title}
      </h4>
      {members.map((member) => (
        <MemberRow
          key={member.id}
          member={member}
          onEdit={() => onEditMember(member)}
          onRemove={() => onRemoveMember(member.id)}
        />
      ))}
    </div>
  );
}

export default function GroupCard({
  group,
  onEdit,
  onDelete,
  onAddMember,
  onEditMember,
  onRemoveMember,
}: GroupCardProps) {
  const leadMembers = group.members.filter((m) => m.voice_type === 'lead');
  const backupMembers = group.members.filter((m) => m.voice_type === 'backup');

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-start justify-between">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-slate-900 truncate">{group.name}</h3>
          {group.description && (
            <p className="text-sm text-slate-500 mt-0.5">{group.description}</p>
          )}
        </div>
        <div className="flex items-center gap-1 ml-2 shrink-0">
          <button
            onClick={onEdit}
            className="p-1.5 text-slate-400 hover:text-brand-ink rounded hover:bg-brand-50"
            title="Editează trupa"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
            title="Șterge trupa"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Members */}
      <div className="px-3 py-3 flex-1">
        {group.members.length === 0 ? (
          <p className="text-sm text-slate-400 italic px-2">Niciun membru adăugat</p>
        ) : (
          <>
            <MemberSection
              title="Voci Lead"
              members={leadMembers}
              onEditMember={onEditMember}
              onRemoveMember={onRemoveMember}
            />
            <MemberSection
              title="Voci Fundal"
              members={backupMembers}
              onEditMember={onEditMember}
              onRemoveMember={onRemoveMember}
            />
          </>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-slate-100">
        <button
          onClick={onAddMember}
          className="w-full text-sm text-brand-ink hover:text-brand-deep font-medium py-1.5 rounded hover:bg-brand-50 transition-colors"
        >
          + Adaugă Membru
        </button>
      </div>
    </div>
  );
}
