'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, Mail, Pencil, Phone, UserMinus } from 'lucide-react';
import { ChurchServant } from '@/lib/api/churchServants';
import ActionsMenu from '@/components/ui/ActionsMenu';
import { listThClass } from '@/components/ui/SortableHeader';
import { formatPhone, phoneHref } from '@/components/members/memberDisplay';

interface ServantsListProps {
  servants: ChurchServant[];
  canManage: boolean;
  /** Leading positions can be changed or removed only by who may manage leaders */
  canManageLeaders: boolean;
  canViewMembers: boolean;
  onChangePosition: (servant: ChurchServant) => void;
  onRemove: (servant: ChurchServant) => void;
}

function PositionBadge({ position }: { position: string }) {
  return (
    <span className="inline-flex w-fit whitespace-nowrap rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-ink">
      {position}
    </span>
  );
}

/** Shown under a leader whose account does not have the Pastor role; the role is never given automatically */
function MissingRoleNote({ servant, canGrant }: { servant: ChurchServant; canGrant: boolean }) {
  if (!servant.leaderWithoutRole) return null;
  const role = servant.leaderRoleName ? `rolul ${servant.leaderRoleName}` : 'rolul de conducător';
  // The role was left pending: it arrives with the account's first password change, nobody has to give it
  if (servant.rolePendingPasswordChange) {
    return (
      <p className="mt-1 text-sm text-amber-800" onClick={(e) => e.stopPropagation()}>
        Acest conducător va primi {role} automat, când își schimbă prima dată parola.
      </p>
    );
  }
  return (
    <p className="mt-1 text-sm text-amber-800" onClick={(e) => e.stopPropagation()}>
      Acest conducător nu are încă {role}. Îl poate da un administrator din{' '}
      {canGrant && servant.accountUserId ? (
        <Link href={`/dashboard/users?user=${servant.accountUserId}`} className="font-semibold underline">Utilizatori</Link>
      ) : 'Utilizatori'}.
    </p>
  );
}

function PhoneLink({ phone, className = '' }: { phone?: string | null; className?: string }) {
  if (!phone) return <span className="text-sm text-slate-400">Fără telefon</span>;
  return (
    <a href={phoneHref(phone)} onClick={(e) => e.stopPropagation()} className={`whitespace-nowrap text-brand-ink hover:underline ${className}`}>
      {formatPhone(phone)}
    </a>
  );
}

/**
 * Phones: name, position, tappable phone, "⋮".
 * Tablet: name, position, phone. Desktop: email under the phone, like the members list.
 */
export default function ServantsList({ servants, canManage, canManageLeaders, canViewMembers, onChangePosition, onRemove }: ServantsListProps) {
  const router = useRouter();
  const open = (servant: ChurchServant) => canViewMembers && router.push(`/dashboard/members/${servant.id}`);
  const canEdit = (servant: ChurchServant) => canManage && (canManageLeaders || !servant.leads_church);
  const rowClass = canViewMembers ? 'cursor-pointer' : '';

  const menu = (servant: ChurchServant) => (
    <ActionsMenu
      label={`Acțiuni pentru ${servant.full_name}`}
      items={[
        { label: 'Vezi fișa', icon: Eye, href: `/dashboard/members/${servant.id}`, hidden: !canViewMembers },
        { label: 'Sună', icon: Phone, href: servant.phone_number ? phoneHref(servant.phone_number) : undefined, hidden: !servant.phone_number },
        { label: 'Trimite email', icon: Mail, href: `mailto:${servant.email}`, hidden: !servant.email },
        { label: 'Schimbă poziția', icon: Pencil, onClick: () => onChangePosition(servant), hidden: !canEdit(servant) },
        { label: 'Elimină din slujitori', icon: UserMinus, danger: true, onClick: () => onRemove(servant), hidden: !canEdit(servant) },
      ]}
    />
  );

  const name = (servant: ChurchServant, className: string) =>
    canViewMembers ? (
      <Link href={`/dashboard/members/${servant.id}`} onClick={(e) => e.stopPropagation()} className={`${className} hover:underline`}>
        {servant.full_name}
      </Link>
    ) : (
      <span className={className}>{servant.full_name}</span>
    );

  return (
    <>
      <ul className="-my-2 divide-y divide-line sm:hidden">
        {servants.map((servant) => (
          <li key={servant.id} onClick={() => open(servant)} className={`flex items-center gap-2 py-3 active:bg-slate-50 ${rowClass}`}>
            <div className="min-w-0 flex-1">
              {name(servant, 'block truncate text-base font-semibold text-ink')}
              <div className="mt-1 flex items-center gap-2">
                <PositionBadge position={servant.church_position} />
                <PhoneLink phone={servant.phone_number} className="text-[15px]" />
              </div>
              <MissingRoleNote servant={servant} canGrant={canManageLeaders} />
            </div>
            {menu(servant)}
          </li>
        ))}
      </ul>

      <table className="hidden w-full table-fixed sm:table">
        <thead className="bg-slate-50">
          <tr>
            <th className={`${listThClass} w-[38%] lg:w-[32%]`}>Nume</th>
            <th className={`${listThClass} w-[22%] lg:w-[18%]`}>Poziție</th>
            <th className={`${listThClass} w-[28%] lg:w-[40%]`}>
              <span className="lg:hidden">Telefon</span><span className="hidden lg:inline">Contact</span>
            </th>
            <th className={`${listThClass} w-[12%] lg:w-[10%]`}><span className="sr-only">Acțiuni</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {servants.map((servant) => (
            <tr key={servant.id} onClick={() => open(servant)} className={`hover:bg-slate-50 ${rowClass}`}>
              <td className="px-4 py-3">
                {name(servant, 'block truncate font-semibold text-ink')}
                <MissingRoleNote servant={servant} canGrant={canManageLeaders} />
              </td>
              <td className="px-4 py-3"><PositionBadge position={servant.church_position} /></td>
              <td className="px-4 py-3 text-sm">
                <PhoneLink phone={servant.phone_number} />
                {servant.email && (
                  <a
                    href={`mailto:${servant.email}`}
                    onClick={(e) => e.stopPropagation()}
                    className="hidden truncate text-xs text-slate-500 hover:underline lg:block"
                    title={servant.email}
                  >
                    {servant.email}
                  </a>
                )}
              </td>
              <td className="px-2 py-1.5">
                <div className="flex justify-end">{menu(servant)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
