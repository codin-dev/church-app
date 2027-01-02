'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { memberApi } from '@/lib/memberApi';
import { Member } from '@/types';
import Link from 'next/link';
import { CloudUpload, Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import Pagination from '@/components/ui/Pagination';
import ListPageHeader, { listCardClass, primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useNewRecordCheck } from '@/hooks/useNewRecordCheck';
import MembersFilters from '@/components/members/MembersFilters';
import { DEFAULT_MEMBER_FILTERS, memberFiltersFromQuery, type MemberFilters } from '@/lib/memberListFilters';
import MembersMobileList from '@/components/members/MembersMobileList';
import MembersTable, { MemberSortField, SortDirection } from '@/components/members/MembersTable';
import DeleteMemberModal from '@/components/members/DeleteMemberModal';
import TagPicker from '@/components/members/tags/TagPicker';

const PAGE_SIZE = 20;

export default function MembersPage() {
  const params = useSearchParams();
  return <MembersList key={params.toString()} initialFilters={memberFiltersFromQuery(params)} />;
}

function MembersList({ initialFilters }: { initialFilters: MemberFilters }) {
  const { hasPermission } = useAuth();
  const { isNew: isNewMember } = useNewRecordCheck('members');
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalMembers, setTotalMembers] = useState(0);
  const [memberToDelete, setMemberToDelete] = useState<Member | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tagTarget, setTagTarget] = useState<Member | null>(null);
  const [filters, setFilters] = useState<MemberFilters>(initialFilters);
  const [sortField, setSortField] = useState<MemberSortField>('full_name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Check if user can delete members (admin only)
  const canDelete = hasPermission('delete_members');
  const onEditTags = hasPermission('edit_members') ? setTagTarget : undefined;

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 500);

    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    loadMembers();
  }, [page, debouncedSearch, filters, sortField, sortDirection]);

  const loadMembers = async () => {
    setLoading(true);
    try {
      const params: any = { page, limit: PAGE_SIZE, search: debouncedSearch };

      if (filters.type === 'members') {
        params.isRegistered = true;
      } else if (filters.type === 'relatives') {
        params.isRegistered = false;
      }

      if (filters.gender !== 'all') {
        params.gender = filters.gender;
      }

      if (filters.status) {
        params.memberStatus = filters.status;
      }

      if (filters.tagIds.length > 0) {
        params.tags = filters.tagIds;
      }

      params.sortBy = sortField;
      params.sortOrder = sortDirection.toUpperCase();

      const response = await memberApi.getAll(params);
      if (response.success && response.data) {
        setMembers(response.data.members);
        setTotalPages(response.data.pagination?.totalPages || 1);
        setTotalMembers(response.data.pagination?.total || 0);
      }
    } catch (error) {
      console.error('Failed to load members:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSort = (field: MemberSortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleFiltersChange = (next: MemberFilters) => {
    setFilters(next);
    setPage(1);
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_MEMBER_FILTERS);
    setSearch('');
    setPage(1);
  };

  const handleDeleteConfirm = async () => {
    if (!memberToDelete) return;

    setDeleting(true);
    try {
      await memberApi.delete(memberToDelete.id);
      setMemberToDelete(null);
      loadMembers();
      notify.success('Membru șters cu succes');
    } catch (error: any) {
      const errorMsg = error?.response?.data?.message || 'Eroare la ștergerea membrului';
      notify.error(errorMsg);
    } finally {
      setDeleting(false);
    }
  };

  const typeLabel = filters.type === 'members' ? 'Înregistrați' : filters.type === 'relatives' ? 'Aparținători' : 'Toți';

  return (
    <div>
      <ListPageHeader
        title="Membri"
        subtitle={<>{totalMembers} {totalMembers === 1 ? 'membru' : 'membri'} ({typeLabel})</>}
        actions={
          <>
            <Link href="/dashboard/members/import-export" className={secondaryButtonClass}>
              <CloudUpload className="h-5 w-5" aria-hidden="true" />
              Import / Export
            </Link>
            <Link href="/dashboard/members/new" className={primaryButtonClass}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              Adaugă membru
            </Link>
          </>
        }
      />

      <div className={listCardClass}>
        <MembersFilters
          search={search}
          onSearchChange={handleSearchChange}
          filters={filters}
          onFiltersChange={handleFiltersChange}
          onReset={handleResetFilters}
        />

        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
          </div>
        ) : members.length === 0 ? (
          <p className="text-center text-slate-600 py-8">Nu există membri</p>
        ) : (
          <>
            <MembersMobileList
              members={members}
              isNew={isNewMember}
              canDelete={canDelete}
              onDelete={setMemberToDelete}
              onEditTags={onEditTags}
            />
            <MembersTable
              members={members}
              isNew={isNewMember}
              canDelete={canDelete}
              onDelete={setMemberToDelete}
              onEditTags={onEditTags}
              sortField={sortField}
              sortDirection={sortDirection}
              onSort={handleSort}
            />

            <div className="flex flex-col sm:flex-row justify-between items-center mt-6 gap-4">
              <div className="text-sm text-slate-600">
                Afișare <span className="font-medium">{((page - 1) * PAGE_SIZE) + 1}</span> - <span className="font-medium">{Math.min(page * PAGE_SIZE, totalMembers)}</span> din <span className="font-medium">{totalMembers}</span> membri
              </div>
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </div>

      {memberToDelete && (
        <DeleteMemberModal
          member={memberToDelete}
          deleting={deleting}
          onCancel={() => setMemberToDelete(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}

      {tagTarget && (
        <TagPicker
          memberId={tagTarget.id}
          memberName={tagTarget.full_name}
          initial={tagTarget.tags ?? []}
          onClose={() => setTagTarget(null)}
          onSaved={(tags) => {
            setMembers(current => current.map(m => (m.id === tagTarget.id ? { ...m, tags } : m)));
            setTagTarget(null);
          }}
        />
      )}
    </div>
  );
}
