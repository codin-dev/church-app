'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  servicePlaylistsApi,
  ServicePlaylist,
  ServicePlaylistWithSongs,
  TopSongStats,
} from '@/lib/api/servicePlaylists';
import styles from './history.module.css';
import { ChartColumn, ClipboardList } from 'lucide-react';

export default function ServicePlaylistHistoryPage() {
  const [archivedPlaylists, setArchivedPlaylists] = useState<ServicePlaylist[]>([]);
  const [topSongs, setTopSongs] = useState<TopSongStats[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<ServicePlaylistWithSongs | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'history' | 'stats'>('history');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [archived, stats] = await Promise.all([
        servicePlaylistsApi.getAllArchived(100),
        servicePlaylistsApi.getTopSongs(20),
      ]);
      setArchivedPlaylists(archived);
      setTopSongs(stats);
    } catch (err: any) {
      console.error('Failed to load data:', err);
      alert('Eroare la încărcarea datelor');
    } finally {
      setLoading(false);
    }
  };

  const handleViewPlaylist = async (playlistId: number) => {
    try {
      const playlist = await servicePlaylistsApi.getById(playlistId);
      setSelectedPlaylist(playlist);
    } catch (err: any) {
      console.error('Failed to load playlist:', err);
      alert('Eroare la încărcarea playlist-ului');
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Se încarcă...</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <Link href="/dashboard/service-playlist" className={styles.backButton}>
            ← Înapoi la Playlist Activ
          </Link>
          <h1 className={styles.title}>Istoric & Statistici</h1>
        </div>
      </div>

      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${viewMode === 'history' ? styles.tabActive : ''}`}
          onClick={() => setViewMode('history')}
        >
          <ClipboardList className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Istoric Playlist-uri ({archivedPlaylists.length})
        </button>
        <button
          className={`${styles.tab} ${viewMode === 'stats' ? styles.tabActive : ''}`}
          onClick={() => setViewMode('stats')}
        >
          <ChartColumn className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Top Cântări ({topSongs.length})
        </button>
      </div>

      {viewMode === 'history' ? (
        <div className={styles.content}>
          {archivedPlaylists.length === 0 ? (
            <div className={styles.empty}>
              <p>Nu există playlist-uri arhivate încă.</p>
            </div>
          ) : (
            <div className={styles.playlistGrid}>
              {archivedPlaylists.map((playlist) => (
                <div key={playlist.id} className={styles.playlistCard}>
                  <div className={styles.playlistCardHeader}>
                    <h3 className={styles.playlistCardTitle}>{playlist.name}</h3>
                    <span className={styles.playlistCardDate}>
                      {new Date(playlist.service_date).toLocaleDateString('ro-RO', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <div className={styles.playlistCardBody}>
                    <p className={styles.playlistCardMeta}>
                      Arhivat:{' '}
                      {new Date(playlist.archived_at!).toLocaleDateString('ro-RO', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                    <button
                      onClick={() => handleViewPlaylist(playlist.id)}
                      className={styles.viewButton}
                    >
                      Vezi Cântări
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className={styles.content}>
          {topSongs.length === 0 ? (
            <div className={styles.empty}>
              <p>Nu există statistici încă.</p>
            </div>
          ) : (
            <div className={styles.statsTable}>
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Titlu</th>
                    <th>Nr.</th>
                    <th>Autor</th>
                    <th>Număr Apariții</th>
                  </tr>
                </thead>
                <tbody>
                  {topSongs.map((song, index) => (
                    <tr key={song.song_id}>
                      <td className={styles.rank}>
                        {index < 3 ? (
                          <span className={`${styles.medal} ${index === 0 ? styles.medalGold : ''}`} aria-label={`Locul ${index + 1}`}>{index + 1}</span>
                        ) : (
                          index + 1
                        )}
                      </td>
                      <td>
                        <Link
                          href={`/dashboard/songs/${song.song_id}`}
                          className={styles.songLink}
                          target="_blank"
                        >
                          {song.title}
                        </Link>
                      </td>
                      <td>{song.number || '-'}</td>
                      <td>{song.author || '-'}</td>
                      <td>
                        <span className={styles.countBadge}>{song.count}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Playlist Detail Modal */}
      {selectedPlaylist && (
        <div className={styles.modalOverlay} onClick={() => setSelectedPlaylist(null)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <div>
                <h2>{selectedPlaylist.name}</h2>
                <p className={styles.modalSubtitle}>
                  {new Date(selectedPlaylist.service_date).toLocaleDateString('ro-RO', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </p>
              </div>
              <button onClick={() => setSelectedPlaylist(null)} className={styles.modalClose}>
                ✕
              </button>
            </div>
            <div className={styles.modalBody}>
              {selectedPlaylist.songs.length === 0 ? (
                <p className={styles.noSongs}>Nicio cântare în acest playlist</p>
              ) : (
                <div className={styles.songsList}>
                  {selectedPlaylist.songs.map((song, index) => (
                    <div key={song.id} className={styles.songItem}>
                      <span className={styles.songNumber}>{index + 1}.</span>
                      <div className={styles.songInfo}>
                        <Link
                          href={`/dashboard/songs/${song.song_id}`}
                          className={styles.songTitle}
                          target="_blank"
                        >
                          {song.title}
                        </Link>
                        <div className={styles.songMeta}>
                          {song.number && <span>Nr. {song.number}</span>}
                          {song.original_key && <span>{song.original_key}</span>}
                          {song.author && <span>{song.author}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
