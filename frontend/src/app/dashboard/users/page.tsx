'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { accessApi, type RoleSummaryDto, type UserListItemDto, type ZonesDto } from '@/lib/api/access';
import ListPageHeader, { primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import UserList from '@/components/access/UserList';
import RoleFilterChips, { INACTIVE_FILTER } from '@/components/access/RoleFilterChips';
import AccessOverview from '@/components/access/AccessOverview';
import UserDetail from '@/components/access/UserDetail';
import RoleEditor from '@/components/access/RoleEditor';
import InviteDialog from '@/components/access/InviteDialog';

function matchesSearch(user: UserListItemDto, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  return user.name.toLowerCase().includes(q)
    || user.email.toLowerCase().includes(q)
    || (digits.length >= 3 && (user.phone ?? '').replace(/\D/g, '').includes(digits));
}

function UsersAccessPage({ currentUserId }: { currentUserId: number | undefined }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const roleFilter = params.get('role');
  const selectedId = params.get('user') ? Number(params.get('user')) : null;
  const editRoleParam = params.get('editRole');
  const editRole = editRoleParam === 'new' ? 'new' : editRoleParam ? Number(editRoleParam) : null;

  const [users, setUsers] = useState<UserListItemDto[] | null>(null);
  const [roles, setRoles] = useState<RoleSummaryDto[]>([]);
  const [zones, setZones] = useState<ZonesDto | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [showOverview, setShowOverview] = useState(false);

  // Every view lives in the address, so links can be shared and Back works.
  const setParam = useCallback((name: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value === null) next.delete(name); else next.set(name, value);
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [params, pathname, router]);

  const reload = useCallback(async () => {
    try {
      const [u, r, z] = await Promise.all([accessApi.listUsers(), accessApi.listRoles(), accessApi.getZones()]);
      setUsers(u);
      setRoles(r);
      setZones(z);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut încărca utilizatorii.');
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const visible = useMemo(() => (users ?? []).filter(u => {
    if (roleFilter === INACTIVE_FILTER) return !u.isActive && matchesSearch(u, search);
    if (roleFilter && !u.roles.some(r => r.key === roleFilter)) return false;
    return matchesSearch(u, search);
  }), [users, roleFilter, search]);

  const openUser = (id: number) => setParam('user', String(id));
  const overview = (
    <AccessOverview
      roles={roles}
      zones={zones}
      onOpenUser={openUser}
      onFilterRole={key => setParam('role', key)}
      onEditRole={id => setParam('editRole', String(id))}
      onCreateRole={() => setParam('editRole', 'new')}
    />
  );

  return (
    <div>
      <ListPageHeader
        title="Utilizatori și acces"
        subtitle={users ? `${users.length} conturi` : 'Se încarcă…'}
        actions={
          <>
            <button type="button" onClick={() => setShowOverview(v => !v)} className={`${secondaryButtonClass} md:hidden`}>
              {showOverview ? 'Înapoi la listă' : 'Privire de ansamblu'}
            </button>
            <button type="button" onClick={() => setParam('invite', '1')} className={primaryButtonClass}>+ Invită</button>
          </>
        }
      />
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className={`${showOverview || selectedId || editRole ? 'hidden md:block' : ''} rounded-2xl border border-line bg-white p-4`}>
          {users && (
            <div className="mb-4">
              <RoleFilterChips users={users} roles={roles} active={roleFilter} onChange={key => setParam('role', key)} />
            </div>
          )}
          <UserList users={visible} search={search} onSearch={setSearch} selectedId={selectedId} onSelect={openUser} />
        </div>
        {editRole ? (
          <div>
            <RoleEditor
              key={editRole}
              roleId={editRole}
              zones={zones}
              onSaved={() => { void reload(); }}
              onOpen={id => setParam('editRole', String(id))}
              onClose={() => setParam('editRole', null)}
            />
          </div>
        ) : selectedId ? (
          <div>
            <UserDetail
              key={selectedId}
              userId={selectedId}
              currentUserId={currentUserId}
              roles={roles}
              onChanged={() => { void reload(); }}
              onClose={() => setParam('user', null)}
            />
          </div>
        ) : (
          <div className={showOverview ? '' : 'hidden md:block'}>{overview}</div>
        )}
      </div>
      {params.get('invite') === '1' && (
        <InviteDialog roles={roles} onInvited={() => { void reload(); }} onClose={() => setParam('invite', null)} />
      )}
    </div>
  );
}

export default function UsersPage() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user?.roles.includes('admin')) {
    return (
      <div className="py-12 text-center">
        <h1 className="mb-4 font-display text-2xl font-semibold tracking-tight text-ink">Acces interzis</h1>
        <p className="text-slate-600">Doar administratorii pot gestiona utilizatorii și accesul.</p>
      </div>
    );
  }
  return (
    <Suspense fallback={null}>
      <UsersAccessPage currentUserId={user.id} />
    </Suspense>
  );
}
