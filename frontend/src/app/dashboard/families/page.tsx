'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, Plus, Trash2, UsersRound } from 'lucide-react';
import { familyApi, FamilyStats } from '@/lib/familyApi';
import { useAuth } from '@/contexts/AuthContext';
import { normalizeForSearch } from '@/lib/stringUtils';
import ActionsMenu from '@/components/ui/ActionsMenu';
import ListToolbar from '@/components/ui/ListToolbar';
import ListPageHeader, { listCardClass, primaryButtonClass } from '@/components/ui/ListPageHeader';
import { listThClass } from '@/components/ui/SortableHeader';
import DeleteFamilyModal from '@/components/families/DeleteFamilyModal';

const memberCountLabel = (count: number) => `${count} ${count === 1 ? 'membru' : 'membri'}`;

export default function FamiliesPage() {
  const { hasPermission } = useAuth();
  const router = useRouter();
  const [families, setFamilies] = useState<FamilyStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [familyToDelete, setFamilyToDelete] = useState<FamilyStats | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canView = hasPermission('view_members');

  // Debounce search input (short, since filtering is local)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);

    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (canView) loadFamilies();
  }, [canView]);

  const loadFamilies = async () => {
    setLoading(true);
    try {
      const response = await familyApi.getAllStats();
      if (response.success && response.data) {
        setFamilies(response.data);
      }
    } catch (error) {
      console.error('Failed to load families:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!familyToDelete) return;

    setDeleting(true);
    try {
      await familyApi.delete(familyToDelete.id);
      setFamilyToDelete(null);
      loadFamilies();
      notify.success('Familie ștearsă cu succes');
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Eroare la ștergerea familiei';
      notify.error(errorMsg);
    } finally {
      setDeleting(false);
    }
  };

  if (!canView) {
    return (
      <div className="text-center py-12">
        <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Acces interzis</h1>
        <p className="text-slate-600">Nu aveți permisiunea de a vizualiza familiile.</p>
      </div>
    );
  }

  const query = normalizeForSearch(debouncedSearch);
  const filteredFamilies = families.filter(family =>
    normalizeForSearch(family.family_name).includes(query) ||
    normalizeForSearch(family.head_name).includes(query)
  );

  const openFamily = (family: FamilyStats) => router.push(`/dashboard/families/${family.id}`);

  // Only empty families can be deleted, so the item only shows for those
  const familyMenu = (family: FamilyStats) => (
    <ActionsMenu
      label={`Acțiuni pentru ${family.family_name}`}
      items={[
        { label: 'Vezi familia', icon: Eye, href: `/dashboard/families/${family.id}` },
        { label: 'Șterge', icon: Trash2, danger: true, onClick: () => setFamilyToDelete(family) },
      ]}
    />
  );

  return (
    <div>
      <ListPageHeader
        title="Familii"
        subtitle={`${filteredFamilies.length} ${filteredFamilies.length === 1 ? 'familie' : 'familii'}`}
        actions={
          <Link href="/dashboard/families/new" className={primaryButtonClass}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            Adaugă familie
          </Link>
        }
      />

      <div className={listCardClass}>
        <ListToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Caută familie sau cap de familie"
          searchLabel="Caută familie"
          activeFilters={0}
        />

        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
          </div>
        ) : filteredFamilies.length === 0 ? (
          <p className="text-center text-slate-600 py-8">
            {search ? 'Nu s-au găsit familii' : 'Nu există familii'}
          </p>
        ) : (
          <>
            {/* Phones: one row per family */}
            <ul className="divide-y divide-line border-y border-line sm:hidden">
              {filteredFamilies.map((family) => (
                <li key={family.id} onClick={() => openFamily(family)} className="flex cursor-pointer items-center gap-3 py-3 active:bg-slate-50">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-ink" aria-hidden="true">
                    <UsersRound className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/dashboard/families/${family.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="block truncate text-base font-semibold text-ink"
                    >
                      {family.family_name}
                    </Link>
                    <p className="truncate text-sm text-slate-600">{family.head_name}</p>
                    <p className="text-xs text-slate-500">{memberCountLabel(family.member_count)}</p>
                  </div>
                  {familyMenu(family)}
                </li>
              ))}
            </ul>

            {/* Tablet and desktop */}
            <table className="hidden w-full table-fixed sm:table">
              <thead className="bg-slate-50">
                <tr>
                  <th className={`${listThClass} w-[40%]`}>Familie</th>
                  <th className={`${listThClass} w-[34%]`}>Cap de familie</th>
                  <th className={`${listThClass} w-[16%]`}>Membri</th>
                  <th className={`${listThClass} w-[10%]`}><span className="sr-only">Acțiuni</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredFamilies.map((family) => (
                  <tr key={family.id} onClick={() => openFamily(family)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/families/${family.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="block truncate font-semibold text-ink hover:underline"
                      >
                        {family.family_name}
                      </Link>
                    </td>
                    <td className="truncate px-4 py-3 text-sm text-slate-600">{family.head_name}</td>
                    <td className="px-4 py-3 text-sm text-slate-600">{memberCountLabel(family.member_count)}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex justify-end">{familyMenu(family)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {familyToDelete && (
        <DeleteFamilyModal
          family={familyToDelete}
          deleting={deleting}
          onCancel={() => setFamilyToDelete(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}
    </div>
  );
}
