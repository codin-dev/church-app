'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Song } from '@/lib/api/songs';
import { NewRecordBadge } from '@/components/ui/NewRecordBadge';
import SortableHeader, { listThClass } from '@/components/ui/SortableHeader';
import { CategoryBadge, ChordsIcon, KeyBadge, SongActionsMenu, hasChords } from './songDisplay';

export type SongSortField = 'title' | 'number' | 'author' | 'category_name';

interface SongsTableProps {
  songs: Song[];
  isNew: (createdAt?: string) => boolean;
  canManage: boolean;
  onDelete: (song: Song) => void;
  sortField: SongSortField;
  sortDirection: 'asc' | 'desc';
  onSort: (field: SongSortField) => void;
}

/**
 * Tablet + desktop layout (sm and up). Tablet: author and key sit under the title.
 * Desktop (lg): separate Autor and Gamă columns.
 */
export default function SongsTable({ songs, isNew, canManage, onDelete, sortField, sortDirection, onSort }: SongsTableProps) {
  const router = useRouter();
  const sortProps = { sortField, sortDirection, onSort };

  return (
    <table className="hidden w-full table-fixed sm:table">
      <thead className="bg-slate-50">
        <tr>
          <SortableHeader field="number" {...sortProps} className="w-[10%] lg:w-[8%]">Nr.</SortableHeader>
          <SortableHeader field="title" {...sortProps} className="w-[52%] lg:w-[38%]">Titlu</SortableHeader>
          <SortableHeader field="category_name" {...sortProps} className="w-[26%] lg:w-[18%]">Categorie</SortableHeader>
          <SortableHeader field="author" {...sortProps} className="hidden lg:table-cell lg:w-[20%]">Autor</SortableHeader>
          <th className={`${listThClass} hidden lg:table-cell lg:w-[8%]`}>Gamă</th>
          <th className={`${listThClass} w-[12%] lg:w-[8%]`}><span className="sr-only">Acțiuni</span></th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {songs.map((song) => {
          const songIsNew = isNew(song.created_at);
          const tabletMeta = [song.author, song.original_key].filter(Boolean).join(' · ');
          return (
            <tr
              key={song.id}
              onClick={() => router.push(`/dashboard/songs/${song.id}`)}
              className={`cursor-pointer hover:bg-slate-50 ${songIsNew ? 'bg-cyan-50/30' : ''}`}
            >
              <td className="px-4 py-3 font-mono text-sm font-semibold text-slate-500">{song.number || '—'}</td>
              <td className="px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Link
                    href={`/dashboard/songs/${song.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="truncate font-semibold text-ink hover:underline"
                  >
                    {song.title}
                  </Link>
                  {hasChords(song) && <ChordsIcon />}
                  <NewRecordBadge isNew={songIsNew} className="shrink-0" />
                </div>
                {tabletMeta && <p className="truncate text-xs text-slate-500 lg:hidden">{tabletMeta}</p>}
              </td>
              <td className="px-4 py-3"><CategoryBadge name={song.category_name} /></td>
              <td className="hidden truncate px-4 py-3 text-sm text-slate-600 lg:table-cell">{song.author || <span className="text-slate-400">—</span>}</td>
              <td className="hidden px-4 py-3 lg:table-cell">
                {song.original_key ? <KeyBadge songKey={song.original_key} /> : <span className="text-slate-400">—</span>}
              </td>
              <td className="px-2 py-1.5">
                <div className="flex justify-end">
                  <SongActionsMenu song={song} canManage={canManage} onDelete={onDelete} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
