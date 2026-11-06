'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ChartColumn, ClipboardList, FileMusic, FileCode, FolderOpen, Plus, Users } from 'lucide-react';
import { songsApi, Song, SongCategory } from '@/lib/api/songs';
import { useAuth } from '@/contexts/AuthContext';
import Pagination from '@/components/ui/Pagination';
import ActionsMenu from '@/components/ui/ActionsMenu';
import ListPageHeader, { listCardClass, primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useNewRecordCheck } from '@/hooks/useNewRecordCheck';
import SongsFilters, { DEFAULT_SONG_FILTERS, SongFilters } from '@/components/songs/list/SongsFilters';
import SongsMobileList from '@/components/songs/list/SongsMobileList';
import SongsTable, { SongSortField } from '@/components/songs/list/SongsTable';
import { useSongImports } from '@/components/songs/list/useSongImports';

const PAGE_SIZE = 20;

export default function SongsPage() {
  const { hasPermission } = useAuth();
  const { isNew: isNewSong } = useNewRecordCheck('songs');
  const [songs, setSongs] = useState<Song[]>([]);
  const [categories, setCategories] = useState<SongCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filters, setFilters] = useState<SongFilters>(DEFAULT_SONG_FILTERS);
  const [sortField, setSortField] = useState<SongSortField>('title');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const canManage = hasPermission('manage_songs');

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);

    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    songsApi.getAllCategories()
      .then(setCategories)
      .catch((err) => console.error('Failed to load categories:', err));
  }, []);

  useEffect(() => {
    loadSongs();
  }, [page, debouncedSearch, filters, sortField, sortDirection]);

  const loadSongs = async () => {
    setLoading(true);
    try {
      const response = await songsApi.getAll({
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch,
        category_id: filters.category ? parseInt(filters.category) : undefined,
        original_key: filters.key || undefined,
        has_chords: filters.chords === 'true' ? true : filters.chords === 'false' ? false : undefined,
        sortField,
        sortDirection,
      });
      setSongs(response.items);
      setTotal(response.total);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la încărcarea cântărilor');
    } finally {
      setLoading(false);
    }
  };

  const { importing, importChordPro, importOpenSong } = useSongImports(loadSongs);

  const handleSort = (field: SongSortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleDelete = async (song: Song) => {
    if (!confirm(`Sigur doriți să ștergeți cântarea "${song.title}"?`)) return;

    try {
      await songsApi.delete(song.id);
      loadSongs();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la ștergerea cântării');
    }
  };

  const handleExport = async () => {
    try {
      await songsApi.exportCSV();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la exportul datelor');
    }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div>
      <ListPageHeader
        title="Cântări"
        subtitle={`${total} ${total === 1 ? 'cântare' : 'cântări'}`}
        actions={
          <>
            <Link href="/dashboard/service-playlist" className={secondaryButtonClass}>
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
              Playlist
            </Link>
            {canManage && (
              <Link href="/dashboard/songs/new" className={primaryButtonClass}>
                <Plus className="h-5 w-5" aria-hidden="true" />
                Adaugă cântare
              </Link>
            )}
            <ActionsMenu
              label="Mai multe opțiuni"
              triggerClassName="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-slate-700 hover:bg-slate-50 transition"
              items={[
                { label: 'Categorii', icon: FolderOpen, href: '/dashboard/songs/categories', hidden: !canManage },
                { label: 'Grup cântăreți', icon: Users, href: '/dashboard/songs/members', hidden: !canManage },
                { label: 'Export CSV', icon: ChartColumn, onClick: handleExport },
                { label: importing ? 'Se importă...' : 'Import ChordPro', icon: FileMusic, onClick: importChordPro, disabled: importing, hidden: !canManage },
                { label: importing ? 'Se importă...' : 'Import OpenSong', icon: FileCode, onClick: importOpenSong, disabled: importing, hidden: !canManage },
              ]}
            />
          </>
        }
      />

      <div className={listCardClass}>
        <SongsFilters
          search={search}
          onSearchChange={(value) => { setSearch(value); setPage(1); }}
          filters={filters}
          onFiltersChange={(next) => { setFilters(next); setPage(1); }}
          onReset={() => { setFilters(DEFAULT_SONG_FILTERS); setSearch(''); setPage(1); }}
          categories={categories}
        />

        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
          </div>
        ) : songs.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-slate-600">Nu există cântări</p>
            {canManage && (
              <Link href="/dashboard/songs/new" className={`${primaryButtonClass} mt-4 inline-flex`}>
                Adaugă prima cântare
              </Link>
            )}
          </div>
        ) : (
          <>
            <SongsMobileList songs={songs} isNew={isNewSong} canManage={canManage} onDelete={handleDelete} />
            <SongsTable
              songs={songs}
              isNew={isNewSong}
              canManage={canManage}
              onDelete={handleDelete}
              sortField={sortField}
              sortDirection={sortDirection}
              onSort={handleSort}
            />

            {totalPages > 1 && (
              <div className="mt-6 flex justify-center">
                <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
