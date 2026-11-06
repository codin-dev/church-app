'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Song } from '@/lib/api/songs';
import { NewRecordBadge } from '@/components/ui/NewRecordBadge';
import { CategoryBadge, ChordsIcon, KeyBadge, SongActionsMenu, hasChords } from './songDisplay';

interface SongsMobileListProps {
  songs: Song[];
  isNew: (createdAt?: string) => boolean;
  canManage: boolean;
  onDelete: (song: Song) => void;
}

/** Phone layout (< sm): number, title, category / key / author, "⋮". */
export default function SongsMobileList({ songs, isNew, canManage, onDelete }: SongsMobileListProps) {
  const router = useRouter();

  return (
    <ul className="divide-y divide-line border-y border-line sm:hidden">
      {songs.map((song) => (
        <li
          key={song.id}
          onClick={() => router.push(`/dashboard/songs/${song.id}`)}
          className={`flex cursor-pointer items-center gap-3 py-3 active:bg-slate-50 ${isNew(song.created_at) ? 'bg-cyan-50/30' : ''}`}
        >
          <span className="w-8 shrink-0 text-right font-mono text-sm font-semibold text-slate-500">{song.number || '—'}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Link
                href={`/dashboard/songs/${song.id}`}
                onClick={(e) => e.stopPropagation()}
                className="truncate text-base font-semibold text-ink"
              >
                {song.title}
              </Link>
              {hasChords(song) && <ChordsIcon />}
              <NewRecordBadge isNew={isNew(song.created_at)} className="shrink-0" />
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-2">
              {song.category_name && <CategoryBadge name={song.category_name} />}
              <KeyBadge songKey={song.original_key} />
              {song.author && <span className="truncate text-xs text-slate-500">{song.author}</span>}
            </div>
          </div>
          <SongActionsMenu song={song} canManage={canManage} onDelete={onDelete} />
        </li>
      ))}
    </ul>
  );
}
