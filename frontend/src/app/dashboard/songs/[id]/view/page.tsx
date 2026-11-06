'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { songsApi, Song, MUSICAL_KEYS_ALL } from '@/lib/api/songs';
import { useAuth } from '@/contexts/AuthContext';
import ChordProRenderer from '@/components/songs/ChordProRenderer';
import { transposeParsedSong, ParsedSong, transposeKeyBySteps, getCapoSuggestions, CapoSuggestion, extractBassNote } from '@/utils/chordTranspose';
import styles from './chordpro-view.module.css';
import AIChatFAB from '@/components/ai-chat/AIChatFAB';
import '../../songsViewAIChatConfig';
import { Guitar, Pencil, Trash2 } from 'lucide-react';
import { API_BASE } from '@/lib/apiBase';

export default function ChordProViewPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const [song, setSong] = useState<Song | null>(null);
  const [parsedSong, setParsedSong] = useState<ParsedSong | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const [downloadingChordPro, setDownloadingChordPro] = useState(false);
  const [downloadingOpenSong, setDownloadingOpenSong] = useState(false);
  const [showChords, setShowChords] = useState(true);
  const [useNumberNotation, setUseNumberNotation] = useState(false);
  const [showBassNotes, setShowBassNotes] = useState(false);
  const [transposeKey, setTransposeKey] = useState<string>('');
  const [fontSize, setFontSize] = useState(100); // percentage, 100 = default
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [capoPosition, setCapoPosition] = useState(0); // 0 = no capo, 1-7 = capo position

  const canManage = hasPermission('manage_songs');

  // Get the "target key" - what we want to sound like (from manual transpose)
  const targetKey = useMemo(() => {
    if (!song?.original_key || !transposeKey) return null;
    return transposeKey;
  }, [transposeKey, song?.original_key]);

  // Calculate displayed chords key based on capo
  // Formula: Displayed Key = Target Key - Capo
  const displayedKey = useMemo(() => {
    if (!song?.original_key || !transposeKey) return transposeKey;
    if (capoPosition === 0) return transposeKey;

    // Transpose down by capo semitones
    return transposeKeyBySteps(transposeKey, -capoPosition);
  }, [transposeKey, capoPosition, song?.original_key]);

  // Handle capo increment
  const handleCapoIncrement = () => {
    if (capoPosition < 7) {
      setCapoPosition(capoPosition + 1);
    }
  };

  // Handle capo decrement
  const handleCapoDecrement = () => {
    if (capoPosition > 0) {
      setCapoPosition(capoPosition - 1);
    }
  };

  // When user manually changes transpose, keep capo but recalculate displayed key
  const handleManualTranspose = (newKey: string) => {
    setTransposeKey(newKey);
    // Capo stays the same, displayedKey will recalculate automatically
  };

  // Handle ESC key to exit fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  // Initialize from query params
  useEffect(() => {
    const keyFromUrl = searchParams.get('key');
    const chordsFromUrl = searchParams.get('chords');
    const fontSizeFromUrl = searchParams.get('fontSize');

    if (keyFromUrl) {
      setTransposeKey(keyFromUrl);
    }
    if (chordsFromUrl !== null) {
      setShowChords(chordsFromUrl === 'true');
    }
    if (fontSizeFromUrl) {
      setFontSize(parseInt(fontSizeFromUrl, 10));
    }
  }, [searchParams]);

  // Provide current client state to AI chat
  const getClientState = useCallback(() => ({
    transposeKey,
    capoPosition,
    fontSize,
    showChords,
    originalKey: song?.original_key || '',
  }), [transposeKey, capoPosition, fontSize, showChords, song?.original_key]);

  // Listen for AI-triggered client-side actions
  useEffect(() => {
    const handler = (e: Event) => {
      const { toolName, args } = (e as CustomEvent).detail;
      switch (toolName) {
        case 'setTranspose':
          if (args.key) setTransposeKey(args.key);
          break;
        case 'setCapo':
          if (args.position !== undefined) setCapoPosition(Math.max(0, Math.min(7, args.position)));
          break;
        case 'setFontSize':
          if (args.size) setFontSize(Math.max(50, Math.min(200, args.size)));
          break;
      }
    };
    window.addEventListener('ai-song-action', handler);
    return () => window.removeEventListener('ai-song-action', handler);
  }, []);

  useEffect(() => {
    if (params.id) {
      loadSong();
    }
  }, [params.id]);

  const loadSong = async () => {
    setLoading(true);
    try {
      // Fetch ChordPro source
      const chordProResponse = await fetch(
        `${API_BASE}/songs/${params.id}/chordpro`,
        {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          },
        }
      );

      if (!chordProResponse.ok) {
        throw new Error('Failed to load ChordPro source');
      }

      const chordProResult = await chordProResponse.json();

      // Fetch song metadata
      const songData = await songsApi.getById(parseInt(params.id as string));
      setSong(songData);

      if (!transposeKey && songData.original_key) {
        setTransposeKey(songData.original_key);
      }

      // Parse the ChordPro source (without transpose - we'll do it client-side)
      const parseResponse = await fetch(
        `${API_BASE}/songs/chordpro/parse`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          },
          body: JSON.stringify({
            chordpro: chordProResult.data.chordpro,
          }),
        }
      );

      if (!parseResponse.ok) {
        throw new Error('Failed to parse ChordPro');
      }

      const parseResult = await parseResponse.json();
      if (!parseResult.data?.parsed) {
        throw new Error('Cântarea nu are un format ChordPro valid.');
      }
      setParsedSong(parseResult.data.parsed);
    } catch (err: any) {
      console.error('Load error:', err);
      alert(err.message || 'Eroare la încărcarea cântării. Asigură-te că cântarea are format ChordPro.');
      router.push('/dashboard/songs');
    } finally {
      setLoading(false);
    }
  };

  // Sync query params when transpose, showChords, or fontSize changes
  useEffect(() => {
    if (!song) return;

    const params = new URLSearchParams();
    if (transposeKey && transposeKey !== song.original_key) {
      params.set('key', transposeKey);
    }
    if (!showChords) {
      params.set('chords', 'false');
    }
    if (fontSize !== 100) {
      params.set('fontSize', fontSize.toString());
    }

    const newUrl = params.toString()
      ? `${window.location.pathname}?${params.toString()}`
      : window.location.pathname;

    window.history.replaceState({}, '', newUrl);
  }, [transposeKey, showChords, fontSize, song]);

  // Client-side transpose - use displayedKey which accounts for capo
  const transposedSong = useMemo(() => {
    if (!parsedSong || !parsedSong.metadata.key || !displayedKey) {
      return parsedSong;
    }

    let result = parsedSong;

    // Apply transposition if needed
    if (parsedSong.metadata.key !== displayedKey) {
      result = transposeParsedSong(parsedSong, parsedSong.metadata.key, displayedKey);
    }

    // Apply bass notes extraction if enabled
    if (showBassNotes) {
      result = {
        ...result,
        sections: result.sections.map(section => ({
          ...section,
          lines: section.lines.map(line => ({
            ...line,
            chords: line.chords?.map(chord => ({
              ...chord,
              chord: extractBassNote(chord.chord),
            })),
          })),
        })),
      };
    }

    return result;
  }, [parsedSong, displayedKey, showBassNotes]);

  const handleDelete = async () => {
    if (!song) return;
    if (!confirm(`Sigur doriți să ștergeți cântarea "${song.title}"?`)) return;

    try {
      await songsApi.delete(song.id);
      router.push('/dashboard/songs');
    } catch (err: any) {
      alert(err.response?.data?.error || 'Eroare la ștergerea cântării');
    }
  };

  const handleDownloadPDF = async () => {
    if (!song || downloadingPDF) return;

    try {
      setDownloadingPDF(true);
      const params = new URLSearchParams({
        transpose_key: displayedKey || transposeKey,
        show_chords: showChords.toString(),
        font_size: fontSize.toString(),
        use_number_notation: useNumberNotation.toString(),
        show_bass_notes: showBassNotes.toString(),
        capo_position: capoPosition.toString(),
      });

      const response = await fetch(
        `${API_BASE}/songs/${song.id}/export/pdf?${params.toString()}`,
        {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          },
        }
      );

      if (!response.ok) throw new Error('PDF export failed');

      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `${song.title.replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, '_').toLowerCase()}.pdf`;
      if (contentDisposition) {
        const match = contentDisposition.match(/filename="(.+)"/);
        if (match) filename = match[1];
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      alert('Eroare la exportul PDF');
      console.error(err);
    } finally {
      setDownloadingPDF(false);
    }
  };

  const handleDownloadChordPro = async () => {
    if (!song || downloadingChordPro) return;

    try {
      setDownloadingChordPro(true);
      const params = new URLSearchParams();
      if (transposeKey && transposeKey !== song.original_key) {
        params.set('transpose_key', transposeKey);
      }

      const response = await fetch(
        `${API_BASE}/songs/${song.id}/export/chordpro${params.toString() ? '?' + params.toString() : ''}`,
        {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          },
        }
      );

      if (!response.ok) throw new Error('ChordPro export failed');

      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `${song.title.replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, '_').toLowerCase()}.cho`;
      if (contentDisposition) {
        const match = contentDisposition.match(/filename="(.+)"/);
        if (match) filename = match[1];
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      alert('Eroare la exportul ChordPro');
      console.error(err);
    } finally {
      setDownloadingChordPro(false);
    }
  };

  const handleDownloadOpenSong = async () => {
    if (!song || downloadingOpenSong) return;

    try {
      setDownloadingOpenSong(true);

      const response = await fetch(
        `${API_BASE}/songs/${song.id}/export/opensong`,
        {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
          },
        }
      );

      if (!response.ok) throw new Error('OpenSong export failed');

      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `${song.title.replace(/[^a-zA-Z0-9\s-]/g, '').replace(/\s+/g, '_').toLowerCase()}.xml`;
      if (contentDisposition) {
        const match = contentDisposition.match(/filename="(.+)"/);
        if (match) filename = match[1];
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      alert('Eroare la exportul OpenSong');
      console.error(err);
    } finally {
      setDownloadingOpenSong(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Se încarcă...</div>
      </div>
    );
  }

  if (!song || !parsedSong) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>
          Cântarea nu a putut fi afișată.{' '}
          <Link href="/dashboard/songs" className={styles.backLink}>Înapoi la listă</Link>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className={isFullscreen ? styles.containerFullscreen : styles.container}>
      {/* Header - hidden in fullscreen */}
      {!isFullscreen && (
        <div className={styles.header}>
          <div className={styles.titleSection}>
            <Link href="/dashboard/songs" className={styles.backLink}>
              ← Înapoi la listă
            </Link>
            <h1 className={styles.title}>
              {song.title}
              {song.number && <span className={styles.songNumber}>Nr. {song.number}</span>}
            </h1>
          </div>
          <div className={styles.headerActions}>
            {/* Fullscreen button */}
            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={styles.fullscreenButton}
              title={isFullscreen ? "Ieși din fullscreen" : "Mod fullscreen"}
            >
              {isFullscreen ? '⤓ Ieșire' : '⤢ Fullscreen'}
            </button>

            {/* Edit button */}
            {canManage && (
              <Link href={`/dashboard/songs/${song.id}/edit`} className={styles.editButton}>
                <Pencil className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Editează
              </Link>
            )}

            {/* More menu (three dots) for secondary actions */}
            <div className={styles.moreMenuWrapper}>
              <button
                onClick={() => setShowMoreMenu(!showMoreMenu)}
                className={styles.moreMenuButton}
                title="Mai multe opțiuni"
              >
                ⋮
              </button>
              {showMoreMenu && (
                <>
                  <div className={styles.moreMenuOverlay} onClick={() => setShowMoreMenu(false)} />
                  <div className={styles.moreMenu}>
                    <button
                      onClick={() => {
                          handleDownloadChordPro();
                          setShowMoreMenu(false);
                        }}
                        disabled={downloadingChordPro}
                      >
                        {downloadingChordPro ? 'Se descarcă...' : 'Descarcă ChordPro'}
                      </button>
                      <button
                        onClick={() => {
                          handleDownloadOpenSong();
                          setShowMoreMenu(false);
                        }}
                        disabled={downloadingOpenSong}
                      >
                        {downloadingOpenSong ? 'Se descarcă...' : 'Descarcă OpenSong XML'}
                      </button>
                      <button
                        onClick={() => {
                          handleDownloadPDF();
                          setShowMoreMenu(false);
                        }}
                        disabled={downloadingPDF}
                      >
                        {downloadingPDF ? 'Se descarcă...' : 'Descarcă PDF'}
                      </button>
                      {canManage && (
                        <button
                          onClick={() => {
                            if (confirm(`Sigur doriți să ștergeți cântarea "${song.title}"?`)) {
                              handleDelete();
                            }
                            setShowMoreMenu(false);
                          }}
                          className={styles.deleteMenuItem}
                        >
                          <Trash2 className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Șterge
                        </button>
                      )}
                    </div>
                  </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen exit button - shown only in fullscreen */}
      {isFullscreen && (
        <button
          onClick={() => setIsFullscreen(false)}
          className={styles.fullscreenExitButton}
          title="Ieși din fullscreen (ESC)"
        >
          ✕ Ieșire fullscreen
        </button>
      )}

      {/* Metadata - hidden in fullscreen */}
      {!isFullscreen && (
        <div className={styles.metadata}>
          {song.author && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Autor:</span>
              <span className={styles.metaValue}>{song.author}</span>
            </div>
          )}
          {song.category_name && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Categorie:</span>
              <span className={styles.categoryBadge}>{song.category_name}</span>
            </div>
          )}
          {song.tempo && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Tempo:</span>
              <span className={styles.metaValue}>{song.tempo}</span>
            </div>
          )}
          {song.time_signature && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Măsură:</span>
              <span className={styles.metaValue}>{song.time_signature}</span>
            </div>
          )}
          {song.created_by_name && (
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Adăugată de:</span>
              <span className={styles.metaValue}>{song.created_by_name}</span>
            </div>
          )}
        </div>
      )}

      {/* Controls - hidden in fullscreen */}
      {!isFullscreen && (
        <div className={styles.controls}>
            <div className={styles.controlGroup}>
              <label className={styles.controlLabel}>
                <input
                  type="checkbox"
                  checked={showChords}
                  onChange={(e) => setShowChords(e.target.checked)}
                  className={styles.checkbox}
                />
                Arată acordurile
              </label>
            </div>

            {showChords && (
              <>
                <div className={styles.controlGroup}>
                  <label className={styles.controlLabel}>
                    <input
                      type="checkbox"
                      checked={useNumberNotation}
                      onChange={(e) => setUseNumberNotation(e.target.checked)}
                      className={styles.checkbox}
                    />
                    Numerotare (Nashville)
                  </label>
                </div>

                {!useNumberNotation && (
                  <div className={styles.controlGroup}>
                    <label className={styles.controlLabel}>
                      <input
                        type="checkbox"
                        checked={showBassNotes}
                        onChange={(e) => setShowBassNotes(e.target.checked)}
                        className={styles.checkbox}
                      />
                      Note Bass
                    </label>
                  </div>
                )}
              </>
            )}

            {showChords && song.original_key && !useNumberNotation && (
              <>
                <div className={styles.controlGroup}>
                  <label htmlFor="view-transposeKey" className={styles.controlLabel}>Gama:</label>
                  <select id="view-transposeKey"
                    value={transposeKey}
                    onChange={(e) => handleManualTranspose(e.target.value)}
                    className={styles.keySelect}
                  >
                    {MUSICAL_KEYS_ALL.map((key) => (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Capo controls */}
                <div className={styles.controlGroup}>
                  <label className={styles.controlLabel}><Guitar className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Capo:</label>
                  <div className={styles.capoControls}>
                    <button
                      onClick={handleCapoDecrement}
                      className={styles.capoButton}
                      disabled={capoPosition === 0}
                      title="Micșorează capo"
                    >
                      −
                    </button>
                    <span className={styles.capoValue}>{capoPosition}</span>
                    <button
                      onClick={handleCapoIncrement}
                      className={styles.capoButton}
                      disabled={capoPosition >= 7}
                      title="Mărește capo"
                    >
                      +
                    </button>
                  </div>
                  {capoPosition > 0 && displayedKey !== transposeKey && (
                    <span className={styles.capoDisplayBadge}>
                      (acorduri în {displayedKey})
                    </span>
                  )}
                </div>
              </>
            )}
        </div>
      )}

      {/* ChordPro Renderer */}
      <div style={{ fontSize: `${fontSize}%` }}>
        <ChordProRenderer
          song={transposedSong || parsedSong}
          showChords={showChords}
          useNumberNotation={useNumberNotation}
          className={styles.songContent}
        />
      </div>

      {/* Floating text size control */}
      <div className={styles.zoomPill}>
        <button
          className={styles.zoomPillBtn}
          onClick={() => setFontSize(Math.max(50, fontSize - 10))}
          disabled={fontSize <= 50}
          aria-label="Micșorează textul"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/></svg>
        </button>
        <button
          className={styles.zoomPillValue}
          onClick={() => setFontSize(100)}
          title={fontSize !== 100 ? 'Click pentru reset la 100%' : 'Mărime text'}
        >
          {fontSize}%
        </button>
        <button
          className={styles.zoomPillBtn}
          onClick={() => setFontSize(Math.min(200, fontSize + 10))}
          disabled={fontSize >= 200}
          aria-label="Mărește textul"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/></svg>
        </button>
      </div>

      {/* Notes */}
      {song.notes && (
        <div className={styles.notes}>
          <h3 className={styles.notesTitle}>Note:</h3>
          <p className={styles.notesText}>{song.notes}</p>
        </div>
      )}

    </div>

    <AIChatFAB module="songs-view" contextId={String(params.id)} getClientState={getClientState} />
    </>
  );
}
