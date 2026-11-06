'use client';

import React, { useState, useCallback, useEffect } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  useDraggable,
  useDroppable,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  rectIntersection,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { restrictToHorizontalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import type { Modifier } from '@dnd-kit/core';
import styles from './ChordProVisualEditor.module.css';
import SectionTextModal from './SectionTextModal';
import { Trash2 } from 'lucide-react';

/**
 * Replace musical symbols b and # with proper symbols ♭ and ♯
 * Used for visual display only - internal representation stays as b and #
 */
function formatMusicalSymbols(chord: string): string {
  return chord.replace(/#/g, '♯').replace(/b/g, '♭');
}

interface ChordAnnotation {
  position: number;
  chord: string;
}

interface LyricsLine {
  text: string;
  chords: ChordAnnotation[];
}

interface Section {
  type: 'verse' | 'chorus' | 'bridge' | 'instrumental' | 'intro' | 'outro' | 'tab';
  label?: string;
  lines: LyricsLine[];
}

interface ParsedSong {
  metadata: {
    title?: string;
    artist?: string;
    key?: string;
    tempo?: number;
    time_signature?: string;
    copyright?: string;
    category?: string;
    number?: string;
  };
  sections: Section[];
}

interface ChordProVisualEditorProps {
  song: ParsedSong;
  onChange: (updatedSong: ParsedSong) => void;
}

interface ChordPickerProps {
  onSelect: (chord: string) => void;
  onClose: () => void;
  currentKey?: string;
  initialChord?: string;
  onDelete?: () => void;
}

// Common chords organized by key
const CHORD_SUGGESTIONS: { [key: string]: string[] } = {
  'C': ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim', 'C7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7'],
  'G': ['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim', 'G7', 'Am7', 'Bm7', 'Cmaj7', 'D7', 'Em7'],
  'D': ['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'C#dim', 'D7', 'Em7', 'F#m7', 'Gmaj7', 'A7', 'Bm7'],
  'A': ['A', 'Bm', 'C#m', 'D', 'E', 'F#m', 'G#dim', 'A7', 'Bm7', 'C#m7', 'Dmaj7', 'E7', 'F#m7'],
  'E': ['E', 'F#m', 'G#m', 'A', 'B', 'C#m', 'D#dim', 'E7', 'F#m7', 'G#m7', 'Amaj7', 'B7', 'C#m7'],
  'F': ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'Edim', 'F7', 'Gm7', 'Am7', 'Bbmaj7', 'C7', 'Dm7'],
};

const COMMON_CHORDS = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'Dm', 'Em', 'Am', 'C7', 'G7', 'D7'];

interface DraggableChordProps {
  id: string;
  chord: string;
  position: number;
  onDelete: () => void;
  onEdit: (e: React.MouseEvent) => void;
}

function DraggableChord({ id, chord, position, onDelete, onEdit }: DraggableChordProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id,
  });

  const longPressTimerRef = React.useRef<NodeJS.Timeout | null>(null);
  const touchStartPosRef = React.useRef<{ x: number; y: number } | null>(null);

  const style = {
    transform: CSS.Translate.toString(transform),
    left: `calc(${position}ch + ${position * 0.05}em)`,
    opacity: isDragging ? 0.5 : 1,
    cursor: isDragging ? 'grabbing' : 'grab',
  };

  // Cancel long press if drag starts
  React.useEffect(() => {
    if (isDragging && longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
      touchStartPosRef.current = null;
    }
  }, [isDragging]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };

    // Start long press timer (600ms)
    longPressTimerRef.current = setTimeout(() => {
      // Trigger edit modal
      onEdit(e as any);
      longPressTimerRef.current = null;
    }, 600);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartPosRef.current || !longPressTimerRef.current) return;

    const touch = e.touches[0];
    const deltaX = Math.abs(touch.clientX - touchStartPosRef.current.x);
    const deltaY = Math.abs(touch.clientY - touchStartPosRef.current.y);

    // Cancel long press if user moved finger more than 10px (drag gesture)
    if (deltaX > 10 || deltaY > 10) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchEnd = () => {
    // Cancel long press if touch ended before timer
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  };

  return (
    <span
      ref={setNodeRef}
      className={styles.chordWrapper}
      style={style}
      onClick={(e) => {
        // Prevent opening chord picker when clicking on chord
        e.stopPropagation();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onEdit(e);
      }}
    >
      <span
        className={styles.chordText}
        {...listeners}
        {...attributes}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        title="Trage pentru a muta acordul, dublu-click pentru editare"
      >
        <span>
          {formatMusicalSymbols(chord)}
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className={styles.deleteChordButton}
          title="Șterge acord"
        >
          ×
        </button>
      </span>
    </span>
  );
}

interface DroppableChordZoneProps {
  id: string;
  children: React.ReactNode;
  className: string;
  style?: React.CSSProperties;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  title: string;
}

function DroppableChordZone({ id, children, className, style, onClick, title }: DroppableChordZoneProps) {
  const { setNodeRef } = useDroppable({
    id,
  });

  return (
    <div
      ref={setNodeRef}
      id={id}
      className={className}
      style={style}
      onClick={onClick}
      title={title}
    >
      {children}
    </div>
  );
}

function ChordPicker({ onSelect, onClose, currentKey, initialChord, onDelete }: ChordPickerProps) {
  const [customChord, setCustomChord] = useState(initialChord || '');
  const [isSequenceMode, setIsSequenceMode] = useState(!!initialChord);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const suggestions = currentKey ? CHORD_SUGGESTIONS[currentKey] || COMMON_CHORDS : COMMON_CHORDS;

  // Focus input when sequence mode is enabled or when editing existing chord
  React.useEffect(() => {
    if ((isSequenceMode || initialChord) && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isSequenceMode, initialChord]);

  const canInsertChord = (): boolean => {
    // Chords can be inserted:
    // - at the beginning (empty input)
    // - after a separator (/ or →)
    if (customChord.length === 0) return true;
    const lastChar = customChord[customChord.length - 1];
    return lastChar === '/' || lastChar === '→';
  };

  const canInsertSpecialChar = (): boolean => {
    // Special chars (/ and →) can be inserted:
    // - after a chord (not at beginning, not after another separator)
    if (customChord.length === 0) return false;
    const lastChar = customChord[customChord.length - 1];
    // Can insert if last char is NOT a separator (meaning it's part of a chord)
    return lastChar !== '/' && lastChar !== '→';
  };

  const handleChordClick = (chord: string) => {
    if (isSequenceMode) {
      // In sequence mode, only add if we can insert a chord
      if (canInsertChord()) {
        setCustomChord((prev) => prev + chord);
      }
    } else {
      // Normal mode, select and close
      onSelect(chord);
    }
  };

  const handleSpecialChar = (char: string) => {
    if (canInsertSpecialChar()) {
      setCustomChord((prev) => prev + char);
    }
  };

  const handleAddChord = () => {
    const trimmed = customChord.trim();
    // Validate: cannot end with / or →
    if (trimmed && trimmed[trimmed.length - 1] !== '/' && trimmed[trimmed.length - 1] !== '→') {
      onSelect(trimmed);
      setCustomChord('');
    }
  };

  return (
    <div className={styles.chordPicker}>
      <div className={styles.chordPickerHeader}>
        <span>Selectează acord</span>
        <button onClick={onClose} className={styles.closeButton}>×</button>
      </div>

      <label className={styles.sequenceCheckbox}>
        <input
          type="checkbox"
          checked={isSequenceMode}
          onChange={(e) => setIsSequenceMode(e.target.checked)}
        />
        <span>Secvență de acorduri</span>
      </label>

      <div className={styles.chordGrid}>
        {suggestions.map((chord) => (
          <button
            key={chord}
            onClick={() => handleChordClick(chord)}
            className={`${styles.chordButton} ${isSequenceMode && !canInsertChord() ? styles.chordButtonDisabled : ''}`}
            disabled={isSequenceMode && !canInsertChord()}
          >
            {formatMusicalSymbols(chord)}
          </button>
        ))}
        {isSequenceMode && (
          <>
            <button
              onClick={() => handleSpecialChar('/')}
              className={`${styles.chordButton} ${!canInsertSpecialChar() ? styles.chordButtonDisabled : ''}`}
              disabled={!canInsertSpecialChar()}
            >
              /
            </button>
            <button
              onClick={() => handleSpecialChar('→')}
              className={`${styles.chordButton} ${!canInsertSpecialChar() ? styles.chordButtonDisabled : ''}`}
              disabled={!canInsertSpecialChar()}
            >
              →
            </button>
          </>
        )}
      </div>

      <div className={styles.customChord}>
        <input
          ref={inputRef}
          type="text"
          placeholder="Acord personalizat..."
          value={customChord}
          onChange={(e) => setCustomChord(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              handleAddChord();
            }
          }}
          className={styles.customChordInput}
        />
        <button
          onClick={handleAddChord}
          className={styles.addButton}
        >
          Adaugă
        </button>
        {initialChord && onDelete && (
          <button
            onClick={() => {
              onDelete();
              onClose();
            }}
            className={styles.deleteButton}
            title="Șterge acordul"
          >
            Șterge
          </button>
        )}
      </div>
    </div>
  );
}

export default function ChordProVisualEditor({ song, onChange }: ChordProVisualEditorProps) {
  const [selectedPosition, setSelectedPosition] = useState<{
    sectionIndex: number;
    lineIndex: number;
    position: number;
    initialChord?: string;
    chordIndex?: number;
  } | null>(null);
  

  // Collapse/Expand state for sections
  const [collapsedSections, setCollapsedSections] = useState<Set<number>>(new Set());

  // Modal state for adding section text
  const [sectionTextModal, setSectionTextModal] = useState<{
    isOpen: boolean;
    sectionType: Section['type'];
  }>({
    isOpen: false,
    sectionType: 'verse',
  });

  // Hover state for line actions
  const [hoveredLine, setHoveredLine] = useState<{
    sectionIndex: number;
    lineIndex: number;
  } | null>(null);

  // Hover state for section actions
  const [hoveredSection, setHoveredSection] = useState<number | null>(null);

  // Drag & drop state
  const [activeChordId, setActiveChordId] = useState<string | null>(null);

  // Grid toggle state
  const [showGrid, setShowGrid] = useState<boolean>(false);

  // Configure sensors for mouse and touch (mobile friendly)
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px movement before drag starts
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 100, // 100ms delay before drag starts on touch (reduced for better UX)
        tolerance: 8,
      },
    })
  );

  // Create snap to character grid modifier
  const snapToCharacterGrid: Modifier = ({ transform }) => {
    // Get font size (assuming JetBrains Mono monospace)
    const fontSize = 16; // default, could be computed from the element
    const charWidth = fontSize * 0.6; // monospace character width
    const letterSpacing = fontSize * 0.05; // letter-spacing: 0.05em
    const effectiveCharWidth = charWidth + letterSpacing;

    // Snap to character grid
    const snappedX = Math.round(transform.x / effectiveCharWidth) * effectiveCharWidth;

    return {
      ...transform,
      x: snappedX,
    };
  };

  // Close floating toolbars when clicking outside
  useEffect(() => {
    const handleClickOutside = () => {
      if (hoveredLine) {
        setHoveredLine(null);
      }
      if (hoveredSection !== null) {
        setHoveredSection(null);
      }
    };

    if (hoveredLine || hoveredSection !== null) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [hoveredLine, hoveredSection]);

  const toggleSectionCollapse = useCallback((sectionIndex: number) => {
    setCollapsedSections(prev => {
      const newSet = new Set(prev);
      if (newSet.has(sectionIndex)) {
        newSet.delete(sectionIndex);
      } else {
        newSet.add(sectionIndex);
      }
      return newSet;
    });
  }, []);

  const handleChordZoneClick = useCallback((
    e: React.MouseEvent<HTMLDivElement>,
    sectionIndex: number,
    lineIndex: number,
    lineText: string
  ) => {
    // Calculate position based on click location
    const div = e.currentTarget;
    const rect = div.getBoundingClientRect();
    const clickX = e.clientX - rect.left;

    // Use monospace font character width (approximately 0.6em) + letter-spacing (0.05em)
    const fontSize = parseFloat(getComputedStyle(div).fontSize);
    const charWidth = fontSize * 0.6;
    const letterSpacing = fontSize * 0.05;
    const effectiveCharWidth = charWidth + letterSpacing;
    const position = Math.floor(clickX / effectiveCharWidth);

    // Open chord picker to add new chord
    setSelectedPosition({
      sectionIndex,
      lineIndex,
      position: Math.min(position, lineText.length),
    });
  }, [song, onChange]);

  const handleChordSelect = useCallback((chord: string) => {
    if (!selectedPosition) return;

    const updatedSong = { ...song };
    const section = updatedSong.sections[selectedPosition.sectionIndex];
    const line = section.lines[selectedPosition.lineIndex];

    if (selectedPosition.chordIndex !== undefined) {
      // Edit mode: replace existing chord
      line.chords[selectedPosition.chordIndex] = {
        position: selectedPosition.position,
        chord,
      };
      // Re-sort in case position changed
      line.chords = line.chords.sort((a, b) => a.position - b.position);
    } else {
      // Add mode: add new chord
      const newChord: ChordAnnotation = {
        position: selectedPosition.position,
        chord,
      };
      line.chords = [...(line.chords || []), newChord].sort((a, b) => a.position - b.position);
    }

    onChange(updatedSong);
    setSelectedPosition(null);
  }, [selectedPosition, song, onChange]);

  const handleChordDelete = useCallback((
    sectionIndex: number,
    lineIndex: number,
    chordIndex: number
  ) => {
    const updatedSong = { ...song };
    const section = updatedSong.sections[sectionIndex];
    const line = section.lines[lineIndex];

    line.chords = line.chords.filter((_, i) => i !== chordIndex);

    onChange(updatedSong);
  }, [song, onChange]);

  const handleChordEdit = useCallback((
    sectionIndex: number,
    lineIndex: number,
    chordIndex: number,
    e: React.MouseEvent
  ) => {
    const section = song.sections[sectionIndex];
    const line = section.lines[lineIndex];
    const chord = line.chords[chordIndex];

    // Open chord picker with existing chord pre-filled
    setSelectedPosition({
      sectionIndex,
      lineIndex,
      position: chord.position,
      initialChord: chord.chord,
      chordIndex,
    });
  }, [song]);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, delta, over } = event;

    setActiveChordId(null);

    if (!over) return;

    // Parse chord ID: format is "chord-{sectionIndex}-{lineIndex}-{chordIndex}"
    const activeId = String(active.id);
    const match = activeId.match(/^chord-(\d+)-(\d+)-(\d+)$/);
    if (!match) return;

    const sectionIndex = parseInt(match[1], 10);
    const lineIndex = parseInt(match[2], 10);
    const chordIndex = parseInt(match[3], 10);

    const updatedSong = { ...song };
    const section = updatedSong.sections[sectionIndex];
    const line = section.lines[lineIndex];
    const chord = line.chords[chordIndex];

    // Convert pixel delta to character offset (snap to grid already applied by modifier)
    const fontSize = 16; // default font size
    const charWidth = fontSize * 0.6; // monospace character width
    const letterSpacing = fontSize * 0.05; // letter-spacing: 0.05em
    const effectiveCharWidth = charWidth + letterSpacing;
    const charOffset = Math.round(delta.x / effectiveCharWidth);
    const newPosition = Math.max(0, Math.min(chord.position + charOffset, line.text.length));

    // Collision detection: check if new position would overlap with other chords
    const chordLength = chord.chord.length;
    const hasCollision = line.chords.some((otherChord, otherIndex) => {
      if (otherIndex === chordIndex) return false; // Skip self

      const otherEnd = otherChord.position + otherChord.chord.length;
      const newEnd = newPosition + chordLength;

      // Check if ranges overlap
      return (newPosition < otherEnd && newEnd > otherChord.position);
    });

    if (!hasCollision) {
      chord.position = newPosition;
      onChange(updatedSong);
    }
  }, [song, onChange]);

  const handleLineTextChange = useCallback((
    sectionIndex: number,
    lineIndex: number,
    newText: string
  ) => {
    const updatedSong = { ...song };
    const section = updatedSong.sections[sectionIndex];
    section.lines[lineIndex].text = newText;

    onChange(updatedSong);
  }, [song, onChange]);

  const handleAddLine = useCallback((sectionIndex: number, afterLineIndex: number) => {
    const updatedSong = { ...song };
    const section = updatedSong.sections[sectionIndex];

    // Insert new line after the specified line index
    section.lines.splice(afterLineIndex + 1, 0, { text: '', chords: [] });

    onChange(updatedSong);
  }, [song, onChange]);

  const handleRemoveLine = useCallback((sectionIndex: number, lineIndex: number) => {
    const updatedSong = { ...song };
    const section = updatedSong.sections[sectionIndex];

    section.lines = section.lines.filter((_, i) => i !== lineIndex);

    onChange(updatedSong);
  }, [song, onChange]);

  const handleAddSection = useCallback((type: Section['type']) => {
    // Check if intro/outro already exists
    if (type === 'intro' || type === 'outro') {
      const existingSection = song.sections.find(s => s.type === type);
      if (existingSection) {
        alert(`${type === 'intro' ? 'Intro' : 'Coda'} există deja în cântare. Puteți avea doar un singur ${type === 'intro' ? 'intro' : 'coda'}.`);
        return;
      }
    }

    // Open modal to get text for the new section
    setSectionTextModal({
      isOpen: true,
      sectionType: type,
    });
  }, [song.sections]);

  const handleSectionTextSave = useCallback((text: string) => {
    const updatedSong = { ...song };
    const type = sectionTextModal.sectionType;

    let label: string | undefined;
    const typeCount = updatedSong.sections.filter(s => s.type === type).length;

    switch (type) {
      case 'verse':
        label = `Strofă ${typeCount + 1}`;
        break;
      case 'chorus':
        label = `Refren ${typeCount + 1}`;
        break;
      case 'intro':
        label = 'Intro';
        break;
      case 'outro':
        label = 'Coda';
        break;
      case 'bridge':
        label = 'Punte';
        break;
      case 'instrumental':
        label = 'Instrumental';
        break;
      case 'tab':
        label = 'Tab';
        break;
      default:
        label = undefined;
    }

    // Split text into lines
    const textLines = text.split('\n');
    const lines: LyricsLine[] = textLines.map(lineText => ({
      text: lineText,
      chords: [],
    }));

    const newSection: Section = {
      type,
      label,
      lines,
    };

    // Position intro at start, outro at end
    if (type === 'intro') {
      updatedSong.sections.unshift(newSection);
    } else if (type === 'outro') {
      updatedSong.sections.push(newSection);
    } else {
      updatedSong.sections.push(newSection);
    }

    onChange(updatedSong);
  }, [song, onChange, sectionTextModal.sectionType]);

  const handleRemoveSection = useCallback((sectionIndex: number) => {
    if (!confirm('Sigur doriți să ștergeți această secțiune?')) return;

    const updatedSong = { ...song };
    updatedSong.sections = updatedSong.sections.filter((_, i) => i !== sectionIndex);

    onChange(updatedSong);
  }, [song, onChange]);

  const handleChangeSectionType = useCallback((sectionIndex: number, newType: Section['type']) => {
    // Check if trying to change to intro/outro when one already exists
    if (newType === 'intro' || newType === 'outro') {
      const existingSection = song.sections.find((s, idx) => s.type === newType && idx !== sectionIndex);
      if (existingSection) {
        alert(`${newType === 'intro' ? 'Intro' : 'Coda'} există deja în cântare. Puteți avea doar un singur ${newType === 'intro' ? 'intro' : 'coda'}.`);
        return;
      }
    }

    const updatedSong = { ...song };
    const section = updatedSong.sections[sectionIndex];
    const oldType = section.type;
    section.type = newType;

    // Update label based on new type
    const typeCount = updatedSong.sections.slice(0, sectionIndex).filter(s => s.type === newType).length;
    switch (newType) {
      case 'verse':
        section.label = `Strofă ${typeCount + 1}`;
        break;
      case 'chorus':
        section.label = `Refren ${typeCount + 1}`;
        break;
      case 'bridge':
        section.label = 'Punte';
        break;
      case 'intro':
        section.label = 'Intro';
        break;
      case 'outro':
        section.label = 'Coda';
        break;
      case 'instrumental':
        section.label = 'Instrumental';
        break;
      case 'tab':
        section.label = 'Tab';
        break;
    }

    // Auto-reposition if changed to/from intro or outro
    if (newType === 'intro' && oldType !== 'intro') {
      // Move to beginning
      const [movedSection] = updatedSong.sections.splice(sectionIndex, 1);
      updatedSong.sections.unshift(movedSection);
    } else if (newType === 'outro' && oldType !== 'outro') {
      // Move to end
      const [movedSection] = updatedSong.sections.splice(sectionIndex, 1);
      updatedSong.sections.push(movedSection);
    }

    onChange(updatedSong);
  }, [song, onChange]);

  const handleMetadataChange = useCallback((field: string, value: string) => {
    const updatedSong = { ...song };
    updatedSong.metadata = {
      ...updatedSong.metadata,
      [field]: value || undefined,
    };
    onChange(updatedSong);
  }, [song, onChange]);

  // Move section up/down handlers
  const handleMoveSectionUp = useCallback((sectionIndex: number) => {
    if (sectionIndex === 0) return;

    const updatedSong = { ...song };
    const [movedSection] = updatedSong.sections.splice(sectionIndex, 1);
    updatedSong.sections.splice(sectionIndex - 1, 0, movedSection);

    onChange(updatedSong);
  }, [song, onChange]);

  const handleMoveSectionDown = useCallback((sectionIndex: number) => {
    if (sectionIndex === song.sections.length - 1) return;

    const updatedSong = { ...song };
    const [movedSection] = updatedSong.sections.splice(sectionIndex, 1);
    updatedSong.sections.splice(sectionIndex + 1, 0, movedSection);

    onChange(updatedSong);
  }, [song, onChange]);

  // Move line up/down handlers
  const handleMoveLineUp = useCallback((sectionIndex: number, lineIndex: number) => {
    if (lineIndex === 0) return;

    const updatedSong = { ...song };
    const section = updatedSong.sections[sectionIndex];
    const [movedLine] = section.lines.splice(lineIndex, 1);
    section.lines.splice(lineIndex - 1, 0, movedLine);

    onChange(updatedSong);
  }, [song, onChange]);

  const handleMoveLineDown = useCallback((sectionIndex: number, lineIndex: number) => {
    const section = song.sections[sectionIndex];
    if (lineIndex === section.lines.length - 1) return;

    const updatedSong = { ...song };
    const updatedSection = updatedSong.sections[sectionIndex];
    const [movedLine] = updatedSection.lines.splice(lineIndex, 1);
    updatedSection.lines.splice(lineIndex + 1, 0, movedLine);

    onChange(updatedSong);
  }, [song, onChange]);

  const getSectionLabel = (section: Section, index: number): string => {
    if (section.label) return section.label;

    const typeCounts = song.sections.slice(0, index).filter(s => s.type === section.type).length;

    switch (section.type) {
      case 'verse': return `Strofă ${typeCounts + 1}`;
      case 'chorus': return `Refren ${typeCounts + 1}`;
      case 'bridge': return 'Punte';
      case 'intro': return 'Intro';
      case 'outro': return 'Coda';
      case 'instrumental': return 'Instrumental';
      case 'tab': return 'Tab';
      default: return 'Secțiune';
    }
  };

  return (
    <div className={styles.visualEditor}>
      {/* Metadata Form */}
      <div className={styles.metadataForm}>
        <h3 className={styles.metadataTitle}>Informații Cântare</h3>
        <div className={styles.metadataGrid}>
          <div className={styles.metadataField}>
            <label className={styles.metadataLabel}>Titlu *</label>
            <input
              type="text"
              value={song.metadata.title || ''}
              onChange={(e) => handleMetadataChange('title', e.target.value)}
              placeholder="Numele cântării..."
              className={styles.metadataInput}
            />
          </div>
          <div className={styles.metadataField}>
            <label className={styles.metadataLabel}>Artist / Autor</label>
            <input
              type="text"
              value={song.metadata.artist || ''}
              onChange={(e) => handleMetadataChange('artist', e.target.value)}
              placeholder="Numele autorului..."
              className={styles.metadataInput}
            />
          </div>
          <div className={styles.metadataField}>
            <label className={styles.metadataLabel}>Gama Originală</label>
            <select
              value={song.metadata.key || ''}
              onChange={(e) => handleMetadataChange('key', e.target.value)}
              className={styles.metadataSelect}
            >
              <option value="">Selectează gama...</option>
              {['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'Cm', 'Dm', 'Em', 'Fm', 'Gm', 'Am', 'Bm'].map(key => (
                <option key={key} value={key}>{key}</option>
              ))}
            </select>
          </div>
          <div className={styles.metadataField}>
            <label className={styles.metadataLabel}>Tempo (BPM)</label>
            <input
              type="number"
              value={song.metadata.tempo || ''}
              onChange={(e) => handleMetadataChange('tempo', e.target.value)}
              placeholder="120"
              className={styles.metadataInput}
            />
          </div>
          <div className={styles.metadataField}>
            <label className={styles.metadataLabel}>Număr</label>
            <input
              type="text"
              value={song.metadata.number || ''}
              onChange={(e) => handleMetadataChange('number', e.target.value)}
              placeholder="123"
              className={styles.metadataInput}
            />
          </div>
          <div className={styles.metadataField}>
            <label className={styles.metadataLabel}>Copyright</label>
            <input
              type="text"
              value={song.metadata.copyright || ''}
              onChange={(e) => handleMetadataChange('copyright', e.target.value)}
              placeholder="© 2024..."
              className={styles.metadataInput}
            />
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className={styles.toolbar}>
        <span className={styles.toolbarLabel}>Adaugă secțiune:</span>
        <button onClick={() => handleAddSection('verse')} className={styles.toolbarButton}>
          + Strofă
        </button>
        <button onClick={() => handleAddSection('chorus')} className={styles.toolbarButton}>
          + Refren
        </button>
        <button onClick={() => handleAddSection('bridge')} className={styles.toolbarButton}>
          + Punte
        </button>
        <button onClick={() => handleAddSection('intro')} className={styles.toolbarButton}>
          + Intro
        </button>
        <button onClick={() => handleAddSection('outro')} className={styles.toolbarButton}>
          + Coda
        </button>
        <button onClick={() => handleAddSection('instrumental')} className={styles.toolbarButton}>
          + Instrumental
        </button>

        <div className={styles.toolbarSeparator}></div>

        <label className={styles.gridToggle}>
          <input
            type="checkbox"
            checked={showGrid}
            onChange={(e) => setShowGrid(e.target.checked)}
            className={styles.gridCheckbox}
          />
          <span className={styles.gridLabel}>Afișează grid pentru acorduri</span>
        </label>
      </div>

      {/* Sections */}
      <div className={styles.sections}>
        {song.sections.map((section, sectionIndex) => (
          <div key={sectionIndex} className={styles.section}>
            <div className={styles.sectionHeader}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSectionCollapse(sectionIndex);
                }}
                className={styles.collapseButton}
                title={collapsedSections.has(sectionIndex) ? "Extinde" : "Colapsează"}
              >
                {collapsedSections.has(sectionIndex) ? '▶' : '▼'}
              </button>
              <select
                value={section.type}
                onChange={(e) => handleChangeSectionType(sectionIndex, e.target.value as Section['type'])}
                className={styles.sectionTypeSelect}
                onClick={(e) => e.stopPropagation()}
              >
                <option value="verse">Strofă</option>
                <option value="chorus">Refren</option>
                <option value="bridge">Punte</option>
                <option value="intro">Intro</option>
                <option value="outro">Coda</option>
                <option value="instrumental">Instrumental</option>
                <option value="tab">Tab</option>
              </select>
              <span className={styles.sectionNumber}>
                {section.label?.match(/\d+/)?.[0] || ''}
              </span>
              <div className={styles.sectionActionsWrapper}>
                <button
                  className={styles.sectionActionsToggle}
                  title="Acțiuni secțiune"
                  onClick={(e) => {
                    e.stopPropagation();
                    setHoveredSection(
                      hoveredSection === sectionIndex ? null : sectionIndex
                    );
                  }}
                >
                  ⋮
                </button>
                {hoveredSection === sectionIndex && (
                  <div className={styles.floatingSectionActions}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveSectionUp(sectionIndex);
                        setHoveredSection(null);
                      }}
                      className={styles.floatingButton}
                      title="Mută în sus"
                      disabled={sectionIndex === 0}
                    >
                      ↑
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveSectionDown(sectionIndex);
                        setHoveredSection(null);
                      }}
                      className={styles.floatingButton}
                      title="Mută în jos"
                      disabled={sectionIndex === song.sections.length - 1}
                    >
                      ↓
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveSection(sectionIndex);
                        setHoveredSection(null);
                      }}
                      className={styles.floatingButtonDelete}
                      title="Șterge secțiunea"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {!collapsedSections.has(sectionIndex) && (
              <div className={styles.lines}>
              {(() => {
                // Calculate max line width for this section
                const maxLineLength = Math.max(
                  ...section.lines.map(l => l.text.length),
                  50 // minimum width in characters
                );
                const inputWidth = `${maxLineLength + 2}ch`; // +2 for padding
                // Always set minWidth to ensure text is visible
                const widthStyle = { minWidth: inputWidth, flex: '1 1 auto' };

                return section.lines.map((line, lineIndex) => {
                // Sort chords by position for rendering, but keep original index
                const sortedChords = line.chords
                  ? line.chords.map((chord, originalIndex) => ({ chord, originalIndex }))
                      .sort((a, b) => a.chord.position - b.chord.position)
                  : [];

                const hasChords = sortedChords.length > 0;

                return (
                  <DndContext
                    key={`dnd-${sectionIndex}-${lineIndex}`}
                    sensors={sensors}
                    modifiers={[restrictToHorizontalAxis, restrictToParentElement, snapToCharacterGrid]}
                    collisionDetection={rectIntersection}
                    onDragEnd={handleDragEnd}
                    onDragStart={(event: DragEndEvent) => setActiveChordId(String(event.active.id))}
                    onDragCancel={() => setActiveChordId(null)}
                  >
                    <div key={lineIndex} className={styles.lineContainer}>
                      {/* Chord zone wrapper - matches inputRow layout */}
                      <div className={styles.chordZoneRow}>
                        {/* Clickable chord zone - matches lyricsInput width */}
                        <DroppableChordZone
                          id={`chord-zone-${sectionIndex}-${lineIndex}`}
                          className={`${styles.chordZone} ${!hasChords ? styles.chordZoneEmpty : ''} ${showGrid ? styles.chordZoneGrid : ''}`}
                          style={widthStyle}
                          onClick={(e) => handleChordZoneClick(e, sectionIndex, lineIndex, line.text)}
                          title="Drag acordul pentru a-l muta sau click pentru a adăuga acord"
                        >
                        {!hasChords && (
                          <span className={styles.chordZonePlaceholder}>
                            Click pentru acorduri
                          </span>
                        )}

                        {/* Draggable chords positioned absolutely within zone */}
                        {sortedChords.map(({ chord, originalIndex }) => {
                          const chordId = `chord-${sectionIndex}-${lineIndex}-${originalIndex}`;

                          return (
                            <DraggableChord
                              key={originalIndex}
                              id={chordId}
                              chord={chord.chord}
                              position={chord.position}
                              onDelete={() => handleChordDelete(sectionIndex, lineIndex, originalIndex)}
                              onEdit={(e) => handleChordEdit(sectionIndex, lineIndex, originalIndex, e)}
                            />
                          );
                        })}
                        </DroppableChordZone>
                        {/* Spacer to match button width */}
                        <div className={styles.chordZoneSpacer} />
                      </div>

                    {/* Input row with floating actions */}
                    <div className={styles.inputRow}>
                      <input
                        type="text"
                        value={line.text}
                        onChange={(e) => handleLineTextChange(sectionIndex, lineIndex, e.target.value)}
                        placeholder="Introduceți versurile..."
                        className={styles.lyricsInput}
                        style={widthStyle}
                      />
                      <div className={styles.lineActionsWrapper}>
                        <button
                          className={styles.lineActionsToggle}
                          title="Acțiuni linie"
                          onClick={(e) => {
                            e.stopPropagation();
                            setHoveredLine(
                              hoveredLine?.sectionIndex === sectionIndex && hoveredLine?.lineIndex === lineIndex
                                ? null
                                : { sectionIndex, lineIndex }
                            );
                          }}
                        >
                          ⋮
                        </button>
                        {hoveredLine?.sectionIndex === sectionIndex && hoveredLine?.lineIndex === lineIndex && (
                          <div className={styles.floatingActions}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveLineUp(sectionIndex, lineIndex);
                              }}
                              className={styles.floatingButton}
                              title="Mută în sus"
                              disabled={lineIndex === 0}
                            >
                              ↑
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveLineDown(sectionIndex, lineIndex);
                              }}
                              className={styles.floatingButton}
                              title="Mută în jos"
                              disabled={lineIndex === section.lines.length - 1}
                            >
                              ↓
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddLine(sectionIndex, lineIndex);
                              }}
                              className={styles.floatingButton}
                              title="Adaugă linie după"
                            >
                              +
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveLine(sectionIndex, lineIndex);
                              }}
                              className={styles.floatingButtonDelete}
                              title="Șterge linia"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* DragOverlay for visual feedback */}
                  <DragOverlay dropAnimation={null}>
                    {activeChordId && activeChordId.startsWith(`chord-${sectionIndex}-${lineIndex}-`) ? (
                      (() => {
                        const match = activeChordId.match(/^chord-\d+-\d+-(\d+)$/);
                        if (!match) return null;
                        const chordIndex = parseInt(match[1], 10);
                        const chord = line.chords[chordIndex];
                        if (!chord) return null;
                        return (
                          <span className={styles.dragOverlay}>
                            {formatMusicalSymbols(chord.chord)}
                          </span>
                        );
                      })()
                    ) : null}
                  </DragOverlay>
                  </DndContext>
                );
              });
            })()}
            </div>
            )}
          </div>
        ))}
      </div>

      {/* Chord Picker Modal */}
      {selectedPosition && (
        <>
          <div className={styles.overlay} onClick={() => {
            setSelectedPosition(null);
          }} />
          <ChordPicker
            onSelect={handleChordSelect}
            onClose={() => {
              setSelectedPosition(null);
            }}
            currentKey={song.metadata.key}
            initialChord={selectedPosition.initialChord}
            onDelete={
              selectedPosition.chordIndex !== undefined
                ? () => {
                    handleChordDelete(
                      selectedPosition.sectionIndex,
                      selectedPosition.lineIndex,
                      selectedPosition.chordIndex!
                    );
                    setSelectedPosition(null);
                  }
                : undefined
            }
          />
        </>
      )}

      {/* Section Text Modal */}
      <SectionTextModal
        isOpen={sectionTextModal.isOpen}
        onClose={() => setSectionTextModal({ ...sectionTextModal, isOpen: false })}
        onSave={handleSectionTextSave}
        sectionType={sectionTextModal.sectionType}
      />
    </div>
  );
}
