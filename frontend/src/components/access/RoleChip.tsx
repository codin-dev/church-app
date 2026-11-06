import type { RoleRef } from '@/lib/api/access';
import { roleChipClass } from './roleStyle';

export default function RoleChip({ role }: { role: RoleRef }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-semibold ${roleChipClass(role)}`}>
      {role.displayName}
    </span>
  );
}
