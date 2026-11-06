'use client';

import React from 'react';
import styles from './ChordProRenderer.module.css';
import { chordToNumber } from '@/utils/chordNumbering';

/**
 * Replace musical symbols b and # with proper symbols ♭ and ♯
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
  chords?: ChordAnnotation[];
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

interface ChordProRendererProps {
  song: ParsedSong;
  showChords?: boolean;
  useNumberNotation?: boolean;
  className?: string;
}

function getSectionLabel(section: Section, sectionIndex: number, allSections: Section[]): string {
  const typeCounts = allSections.slice(0, sectionIndex).filter(s => s.type === section.type).length;

  switch (section.type) {
    case 'verse':
      return section.label || `Strofă ${typeCounts + 1}`;
    case 'chorus':
      return section.label || `Refren ${typeCounts + 1}`;
    case 'bridge':
      return 'Punte';
    case 'intro':
      return 'Intro';
    case 'outro':
      return 'Coda';
    case 'instrumental':
      return 'Instrumental';
    case 'tab':
      return 'Tab';
    default:
      return 'Secțiune';
  }
}

function getSectionClassName(sectionType: Section['type']): string {
  switch (sectionType) {
    case 'chorus':
      return styles.sectionChorus;
    case 'bridge':
      return styles.sectionBridge;
    case 'intro':
      return styles.sectionIntro;
    case 'outro':
      return styles.sectionCoda;
    case 'instrumental':
      return styles.sectionInstrumental;
    default:
      return '';
  }
}

export default function ChordProRenderer({ song, showChords = true, useNumberNotation = false, className }: ChordProRendererProps) {
  const songKey = song.metadata.key || 'C'; // Default to C if no key specified

  const renderLine = (line: LyricsLine) => {
    // When chords are hidden, clean up the text:
    // 1. Remove pattern X_+X (repeated character separated by underscores)
    // 2. Remove remaining underscores
    let displayText = line.text;
    if (!showChords) {
      // Replace pattern: same character separated by one or more underscores -> single character
      // Example: "o_o" or "o__o" or "o___o" -> "o"
      displayText = displayText.replace(/(.)\_{1,}\1/g, '$1');
      // Remove any remaining underscores
      displayText = displayText.replace(/_/g, '');
    }

    if (!line.chords || line.chords.length === 0 || !showChords) {
      // No chords or chords hidden, just return the display text
      return <>{displayText}</>;
    }

    // Sort chords by position
    const sortedChords = [...line.chords].sort((a, b) => a.position - b.position);

    const segments: React.ReactNode[] = [];
    let lastPosition = 0;

    sortedChords.forEach((chord, index) => {
      // Add text before this chord
      if (chord.position > lastPosition) {
        segments.push(
          <span key={`text-${index}`}>
            {line.text.substring(lastPosition, chord.position)}
          </span>
        );
      }

      // Add chord with wrapper for positioning
      const displayChord = useNumberNotation
        ? chordToNumber(chord.chord, songKey)
        : formatMusicalSymbols(chord.chord);

      segments.push(
        <span key={`chord-wrapper-${index}`} className={styles.chordWrapper}>
          <span
            className={styles.chordNoStyle}
            dangerouslySetInnerHTML={{ __html: displayChord }}
          />
        </span>
      );

      lastPosition = chord.position;
    });

    // Add remaining text after last chord
    if (lastPosition < line.text.length) {
      segments.push(
        <span key="text-end">
          {line.text.substring(lastPosition)}
        </span>
      );
    }

    return <>{segments}</>;
  };

  return (
    <div className={`${styles.container} ${className || ''}`}>
      {song.sections.map((section, sectionIndex) => {
        const sectionTypeClass = getSectionClassName(section.type);

        return (
          <div key={sectionIndex} className={styles.section}>
            <div className={styles.sectionLabel}>
              {getSectionLabel(section, sectionIndex, song.sections)}
            </div>

            <div className={`${styles.sectionContent} ${sectionTypeClass}`}>
              {section.lines.map((line, lineIndex) => {
                const hasChords = showChords && line.chords && line.chords.length > 0;
                const lineClass = hasChords ? styles.line : `${styles.line} ${styles.lineNoChords}`;

                return (
                  <div key={lineIndex} className={lineClass}>
                    {renderLine(line)}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
