import type { RoleSummaryDto, ZonesDto } from '@/lib/api/access';
import RoleCards from './RoleCards';
import WhoCanPanel from './WhoCanPanel';

interface Props {
  roles: RoleSummaryDto[];
  zones: ZonesDto | null;
  onOpenUser: (id: number) => void;
  onFilterRole: (roleKey: string) => void;
  onEditRole: (roleId: number) => void;
  onCreateRole: () => void;
}

/** Shown beside the list when nobody is selected: who can do what, and the roles with their people. */
export default function AccessOverview({ roles, zones, onOpenUser, onFilterRole, onEditRole, onCreateRole }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <WhoCanPanel zones={zones} onOpenUser={onOpenUser} />
      <RoleCards roles={roles} onShowPeople={onFilterRole} onEdit={onEditRole} onCreate={onCreateRole} />
    </div>
  );
}
