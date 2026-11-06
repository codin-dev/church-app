'use client';

import React, { useRef, useEffect } from 'react';
import styles from './ChordProSourceEditor.module.css';
import { Lightbulb } from 'lucide-react';

interface ValidationError {
  line: number;
  message: string;
}

interface ChordProSourceEditorProps {
  value: string;
  onChange: (value: string) => void;
  errors?: ValidationError[];
}

export default function ChordProSourceEditor({
  value,
  onChange,
  errors = [],
}: ChordProSourceEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
  };

  // Get error lines for highlighting
  const errorLines = new Set(errors.map(e => e.line));

  // Render with line numbers
  const lines = value.split('\n');

  return (
    <div className={styles.container}>
      {/* Help panel */}
      <div className={styles.helpPanel}>
        <h3 className={styles.helpTitle}><Lightbulb className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />ChordPro Quick Reference</h3>
        <div className={styles.helpContent}>
          <div className={styles.helpSection}>
            <strong>Metadata:</strong>
            <code>{'{title: ...}'}</code>
            <code>{'{artist: ...}'}</code>
            <code>{'{key: C}'}</code>
            <code>{'{tempo: 120}'}</code>
          </div>
          <div className={styles.helpSection}>
            <strong>Sections:</strong>
            <code>{'{start_of_verse: Strofa 1}'}</code>
            <code>{'{end_of_verse}'}</code>
            <code>{'{start_of_chorus}'}</code>
            <code>{'{end_of_chorus}'}</code>
            <code>{'{start_of_bridge}'}</code>
            <code>{'{start_of_intro}'}</code>
            <code>{'{start_of_outro}'}</code>
            <code>{'{start_of_instrumental}'}</code>
          </div>
          <div className={styles.helpSection}>
            <strong>Chords:</strong>
            <code>[C]</code>
            <code>[Am]</code>
            <code>[G7]</code>
            <code>[C/G]</code>
          </div>
        </div>
      </div>

      {/* Editor */}
      <div className={styles.editorWrapper}>
        {/* Line numbers */}
        <div className={styles.lineNumbers}>
          {lines.map((_, index) => (
            <div
              key={index}
              className={`${styles.lineNumber} ${errorLines.has(index + 1) ? styles.lineNumberError : ''}`}
            >
              {index + 1}
            </div>
          ))}
        </div>

        {/* Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleChange}
          className={styles.textarea}
          placeholder="Introdu ChordPro aici..."
          spellCheck={false}
        />
      </div>

      {/* Syntax guide footer */}
      <div className={styles.footer}>
        <span className={styles.footerItem}>
          <span className={styles.metadataColor}>■</span> Metadata
        </span>
        <span className={styles.footerItem}>
          <span className={styles.directiveColor}>■</span> Directives
        </span>
        <span className={styles.footerItem}>
          <span className={styles.chordColor}>■</span> Chords
        </span>
      </div>
    </div>
  );
}
