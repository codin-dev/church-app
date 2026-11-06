'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import {
  servicePlaylistsApi,
  ServicePlaylistWithSongs,
  ServicePlaylistSong,
} from '@/lib/api/servicePlaylists';
import { songsApi, Song } from '@/lib/api/songs';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { restrictToVerticalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import styles from './service-playlist.module.css';
import { normalizeForSearch } from '@/lib/stringUtils';
import { ChartColumn, ListPlus, Music, Pencil } from 'lucide-react';

interface SortableSongItemProps {
  song: ServicePlaylistSong;
  index: number;
  canManage: boolean;
  onRemove: (songId: number) => void;
}

function SortableSongItem({ song, index, canManage, onRemove }: SortableSongItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: song.id, disabled: !canManage });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${styles.songItem} ${isDragging ? styles.dragging : ''}`}
    >
      <div className={styles.songInfo}>
        <span className={styles.songOrder}>{index + 1}.</span>
        {canManage && (
          <span className={styles.dragHandle} {...listeners} {...attributes}>
            ⋮⋮
          </span>
        )}
        <div className={styles.songDetails}>
          <Link
            href={`/dashboard/songs/${song.song_id}`}
            className={styles.songTitle}
            target="_blank"
          >
            {song.title}
          </Link>
          <div className={styles.songMeta}>
            {song.number && <span className={styles.metaBadge}>Nr. {song.number}</span>}
            {song.original_key && <span className={styles.metaBadge}>{song.original_key}</span>}
            {song.author && <span className={styles.metaText}>{song.author}</span>}
          </div>
        </div>
      </div>
      {canManage && (
        <button
          onClick={() => onRemove(song.song_id)}
          className={styles.removeButton}
          title="Șterge din playlist"
        >
          ✕
        </button>
      )}
    </div>
  );
}

export default function ServicePlaylistPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [playlist, setPlaylist] = useState<ServicePlaylistWithSongs | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingName, setEditingName] = useState(false);
  const [playlistName, setPlaylistName] = useState('');
  const [showAddSongModal, setShowAddSongModal] = useState(false);
  const [allSongs, setAllSongs] = useState<Song[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const canManage = hasPermission('manage_songs');

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px movement before drag starts
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 100, // 100ms delay before drag starts on touch
        tolerance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    loadPlaylist();
  }, []);

  const loadPlaylist = async () => {
    setLoading(true);
    try {
      const data = await servicePlaylistsApi.getActive();
      setPlaylist(data);
      if (data) {
        setPlaylistName(data.name);
      }
    } catch (err: any) {
      console.error('Failed to load playlist:', err);
      // Only show alert for actual errors, not for 404 (no active playlist)
      if (err.response?.status !== 404) {
        alert('Eroare la încărcarea playlist-ului');
      }
    } finally {
      setLoading(false);
    }
  };

  const loadAllSongs = async () => {
    try {
      const response = await songsApi.getAll({ limit: 1000 });
      setAllSongs(response.items);
    } catch (err: any) {
      console.error('Failed to load songs:', err);
    }
  };

  const handleCreateNew = async () => {
    try {
      const suggestion = await servicePlaylistsApi.suggestName();

      const name = prompt('Nume playlist:', suggestion.name);
      if (!name) return;

      // If no playlist exists, use create. Otherwise use archiveAndCreateNew
      if (playlist) {
        await servicePlaylistsApi.archiveAndCreateNew({
          name,
          service_date: suggestion.service_date,
        });
      } else {
        await servicePlaylistsApi.create({
          name,
          service_date: suggestion.service_date,
        });
      }

      await loadPlaylist();
      alert('Playlist nou creat cu succes!');
    } catch (err: any) {
      console.error('Failed to create playlist:', err);
      alert(err.response?.data?.error || 'Eroare la crearea playlist-ului');
    }
  };

  const handleUpdateName = async () => {
    if (!playlist || !playlistName.trim()) return;

    try {
      await servicePlaylistsApi.update(playlist.id, {
        name: playlistName.trim(),
      });
      setPlaylist({ ...playlist, name: playlistName.trim() });
      setEditingName(false);
      alert('Nume actualizat cu succes!');
    } catch (err: any) {
      console.error('Failed to update name:', err);
      alert('Eroare la actualizarea numelui');
    }
  };

  const handleAddSong = async (songId: number) => {
    if (!playlist) return;

    try {
      const updated = await servicePlaylistsApi.addSong(playlist.id, songId);
      setPlaylist(updated);
      setShowAddSongModal(false);
      setSearchQuery('');
    } catch (err: any) {
      console.error('Failed to add song:', err);
      alert(err.response?.data?.error || 'Eroare la adăugarea cântării');
    }
  };

  const handleRemoveSong = async (songId: number) => {
    if (!playlist) return;
    if (!confirm('Sigur vrei să ștergi această cântare din playlist?')) return;

    try {
      const updated = await servicePlaylistsApi.removeSong(playlist.id, songId);
      setPlaylist(updated);
    } catch (err: any) {
      console.error('Failed to remove song:', err);
      alert('Eroare la ștergerea cântării');
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || !playlist || active.id === over.id) return;

    const oldIndex = playlist.songs.findIndex((song) => song.id === active.id);
    const newIndex = playlist.songs.findIndex((song) => song.id === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    const reorderedSongs = arrayMove(playlist.songs, oldIndex, newIndex);

    // Update order_index for all songs
    const updatedSongs = reorderedSongs.map((song, idx) => ({
      ...song,
      order_index: idx,
    }));

    // Optimistically update UI
    setPlaylist({ ...playlist, songs: updatedSongs });

    try {
      const songOrders = updatedSongs.map((song, index) => ({
        song_id: song.song_id,
        order_index: index,
      }));

      await servicePlaylistsApi.reorderSongs(playlist.id, songOrders);
    } catch (err: any) {
      console.error('Failed to reorder songs:', err);
      alert('Eroare la reordonarea cântărilor');
      // Reload to get correct order
      loadPlaylist();
    }
  };

  const filteredSongs = allSongs.filter(
    (song) =>
      !playlist?.songs.some((ps) => ps.song_id === song.id) &&
      (normalizeForSearch(song.title).includes(normalizeForSearch(searchQuery)) ||
        normalizeForSearch(song.number).includes(normalizeForSearch(searchQuery)) ||
        normalizeForSearch(song.author).includes(normalizeForSearch(searchQuery)))
  );

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Se încarcă...</div>
      </div>
    );
  }

  if (!playlist) {
    return (
      <div className={styles.container}>
        <div className={styles.empty}>
          <h2>Nu există playlist activ</h2>
          <p>Creează un playlist pentru slujba următoare.</p>
          {canManage && (
            <button onClick={handleCreateNew} className={styles.createButton}>
              + Creează Playlist
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <Link href="/dashboard/songs" className={styles.backButton}>
            ← Înapoi la Cântări
          </Link>
          {editingName ? (
            <div className={styles.nameEditor}>
              <input
                type="text"
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                className={styles.nameInput}
                autoFocus
              />
              <button onClick={handleUpdateName} className={styles.saveButton}>
                ✓
              </button>
              <button
                onClick={() => {
                  setEditingName(false);
                  setPlaylistName(playlist.name);
                }}
                className={styles.cancelButton}
              >
                ✕
              </button>
            </div>
          ) : (
            <h1 className={styles.title} onClick={() => canManage && setEditingName(true)}>
              {playlist.name}
              {canManage && <span className={styles.editIcon}><Pencil className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /></span>}
            </h1>
          )}
          <p className={styles.subtitle}>
            {new Date(playlist.service_date).toLocaleDateString('ro-RO', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <p className={styles.songCount}>
            {playlist.songs.length} {playlist.songs.length === 1 ? 'cântare' : 'cântări'}
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/dashboard/service-playlist/history" className={styles.historyButton}>
            <ChartColumn className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Istoric & Statistici
          </Link>
          {canManage && (
            <button onClick={handleCreateNew} className={styles.archiveButton}>
              <ListPlus className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Crează alt playlist
            </button>
          )}
        </div>
      </div>

      {playlist.songs.length === 0 ? (
        <div className={styles.emptyPlaylist}>
          <p>Playlist-ul este gol. Adaugă primele cântări!</p>
          {canManage && (
            <button
              onClick={() => {
                loadAllSongs();
                setShowAddSongModal(true);
              }}
              className={styles.addButton}
            >
              + Adaugă Cântare
            </button>
          )}
        </div>
      ) : (
        <>
          <div className={styles.songsHeader}>
            <h2>Cântări ({playlist.songs.length})</h2>
            {canManage && (
              <button
                onClick={() => {
                  loadAllSongs();
                  setShowAddSongModal(true);
                }}
                className={styles.addButton}
              >
                + Adaugă Cântare
              </button>
            )}
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            modifiers={[restrictToVerticalAxis]}
          >
            <SortableContext
              items={playlist.songs.map((song) => song.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className={styles.songsList}>
                {playlist.songs.map((song, index) => (
                  <SortableSongItem
                    key={song.id}
                    song={song}
                    index={index}
                    canManage={canManage}
                    onRemove={handleRemoveSong}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </>
      )}

      {/* Add Song Modal */}
      {showAddSongModal && (
        <div className={styles.modalOverlay} onClick={() => setShowAddSongModal(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>Adaugă Cântare</h2>
              <button onClick={() => setShowAddSongModal(false)} className={styles.modalClose}>
                ✕
              </button>
            </div>
            <div className={styles.modalBody}>
              <input
                type="text"
                placeholder="Caută după titlu, număr, autor..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={styles.searchInput}
                autoFocus
              />
              <div className={styles.songSelectList}>
                {filteredSongs.length === 0 ? (
                  <p className={styles.noResults}>
                    {searchQuery ? 'Nu s-au găsit rezultate' : 'Toate cântările sunt deja în playlist'}
                  </p>
                ) : (
                  filteredSongs.map((song) => (
                    <button
                      key={song.id}
                      onClick={() => handleAddSong(song.id)}
                      className={styles.songSelectItem}
                    >
                      <div className={styles.songSelectInfo}>
                        <div className={styles.songSelectTitle}>
                          {song.title}
                          {song.chordpro_source &&
                            (song.chordpro_source.match(/\[/g) || []).length > 1 &&
                            (song.chordpro_source.match(/\]/g) || []).length > 1 && (
                              <span
                                className={styles.chordsIndicator}
                                title="Cântare cu acorduri"
                              >
                                <Music className="h-4 w-4" aria-hidden="true" />
                              </span>
                            )}
                        </div>
                        <div className={styles.songSelectMeta}>
                          {song.number && <span>Nr. {song.number}</span>}
                          {song.original_key && <span>{song.original_key}</span>}
                          {song.author && <span>{song.author}</span>}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
