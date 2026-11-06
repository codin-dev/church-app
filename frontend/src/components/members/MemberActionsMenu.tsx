'use client';

import { Eye, Pencil, Phone, Trash2 } from 'lucide-react';
import { Member } from '@/types';
import ActionsMenu from '@/components/ui/ActionsMenu';
import { phoneHref } from './memberDisplay';

interface MemberActionsMenuProps {
  member: Member;
  canDelete: boolean;
  onDelete: (member: Member) => void;
}

/** Row "⋮" menu for a member: view, call, edit, delete. */
export default function MemberActionsMenu({ member, canDelete, onDelete }: MemberActionsMenuProps) {
  return (
    <ActionsMenu
      label={`Acțiuni pentru ${member.full_name}`}
      items={[
        { label: 'Vezi fișa', icon: Eye, href: `/dashboard/members/${member.id}` },
        { label: 'Sună', icon: Phone, href: member.phone_number ? phoneHref(member.phone_number) : undefined, hidden: !member.phone_number },
        { label: 'Editează', icon: Pencil, href: `/dashboard/members/${member.id}/edit` },
        { label: 'Șterge', icon: Trash2, danger: true, onClick: () => onDelete(member), hidden: !canDelete },
      ]}
    />
  );
}
