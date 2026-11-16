'use client';

import { Eye, Pencil, Phone, Tag, Trash2 } from 'lucide-react';
import { Member } from '@/types';
import ActionsMenu from '@/components/ui/ActionsMenu';
import { phoneHref } from './memberDisplay';

interface MemberActionsMenuProps {
  member: Member;
  canDelete: boolean;
  onDelete: (member: Member) => void;
  /** Opens the tag picker; absent for whoever may not change tags */
  onEditTags?: (member: Member) => void;
}

/** Row "⋮" menu for a member: view, call, edit, tags, delete. */
export default function MemberActionsMenu({ member, canDelete, onDelete, onEditTags }: MemberActionsMenuProps) {
  return (
    <ActionsMenu
      label={`Acțiuni pentru ${member.full_name}`}
      items={[
        { label: 'Vezi fișa', icon: Eye, href: `/dashboard/members/${member.id}` },
        { label: 'Sună', icon: Phone, href: member.phone_number ? phoneHref(member.phone_number) : undefined, hidden: !member.phone_number },
        { label: 'Editează', icon: Pencil, href: `/dashboard/members/${member.id}/edit` },
        { label: 'Etichete', icon: Tag, onClick: () => onEditTags?.(member), hidden: !onEditTags },
        { label: 'Șterge', icon: Trash2, danger: true, onClick: () => onDelete(member), hidden: !canDelete },
      ]}
    />
  );
}
