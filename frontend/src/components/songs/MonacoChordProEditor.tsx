'use client';

import React, { useRef, useCallback, useEffect, useState } from 'react';
import Editor, { OnMount, BeforeMount } from '@monaco-editor/react';
import type { editor } from 'monaco-editor';
import {
  CHORDPRO_LANGUAGE_ID,
  chordproLanguage,
  chordproLanguageConfig,
  chordproThemeRules,
  chordproCompletionProvider,
  chordproFoldingProvider,
} from '@/lib/monaco/chordpro-language';
import styles from './ChordProSourceEditor.module.css';

interface ValidationError {
  line: number;
  message: string;
}

interface MonacoChordProEditorProps {
  value: string;
  onChange: (value: string) => void;
  errors?: ValidationError[];
}

const CHORDPRO_THEME_ID = 'chordpro-light';

export default function MonacoChordProEditor({
  value,
  onChange,
  errors = [],
}: MonacoChordProEditorProps) {
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof import('monaco-editor') | null>(null);

  // Register language and theme before editor mounts
  const handleBeforeMount: BeforeMount = useCallback((monaco) => {
    if (!monaco.languages.getLanguages().some((lang: { id: string }) => lang.id === CHORDPRO_LANGUAGE_ID)) {
      monaco.languages.register({ id: CHORDPRO_LANGUAGE_ID });
      monaco.languages.setMonarchTokensProvider(CHORDPRO_LANGUAGE_ID, chordproLanguage);
      monaco.languages.setLanguageConfiguration(CHORDPRO_LANGUAGE_ID, chordproLanguageConfig);
      monaco.languages.registerCompletionItemProvider(CHORDPRO_LANGUAGE_ID, chordproCompletionProvider);
      monaco.languages.registerFoldingRangeProvider(CHORDPRO_LANGUAGE_ID, chordproFoldingProvider);
    }

    monaco.editor.defineTheme(CHORDPRO_THEME_ID, {
      base: 'vs',
      inherit: true,
      rules: chordproThemeRules,
      colors: {
        'editor.background': '#ffffff',
        'editor.lineHighlightBackground': '#f8fafc',
        'editorLineNumber.foreground': '#9ca3af',
        'editorLineNumber.activeForeground': '#374151',
      },
    });
  }, []);

  const handleMount: OnMount = useCallback((editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
  }, []);

  // Update error markers when errors change
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    const model = editor.getModel();
    if (!model) return;

    const markers: editor.IMarkerData[] = errors.map((err) => ({
      severity: monaco.MarkerSeverity.Error,
      message: err.message,
      startLineNumber: err.line,
      startColumn: 1,
      endLineNumber: err.line,
      endColumn: model.getLineMaxColumn(err.line),
    }));

    monaco.editor.setModelMarkers(model, 'chordpro-validation', markers);
  }, [errors]);

  const handleChange = useCallback((val: string | undefined) => {
    onChange(val ?? '');
  }, [onChange]);

  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <div className={styles.container}>
      {/* Collapsible help panel */}
      <button
        className={styles.helpToggle}
        onClick={() => setHelpOpen(!helpOpen)}
        type="button"
      >
        <span className={styles.helpToggleIcon}>{helpOpen ? '\u25B4' : '\u25BE'}</span>
        <span>ChordPro Quick Reference</span>
        <span className={styles.helpToggleHint}>
          {!helpOpen && (
            <>
              <code className={`${styles.hintCode} ${styles.hintMetadata}`}>{'{metadata}'}</code>
              <code className={`${styles.hintCode} ${styles.hintDirective}`}>{'{section}'}</code>
              <code className={`${styles.hintCode} ${styles.hintChord}`}>[chord]</code>
              <code className={`${styles.hintCode} ${styles.hintComment}`}># comment</code>
            </>
          )}
        </span>
      </button>
      {helpOpen && (
        <div className={styles.helpPanel}>
          <div className={styles.helpContent}>
            <div className={styles.helpSection}>
              <strong className={styles.labelMetadata}>Metadata:</strong>
              <code className={styles.codeMetadata}>{'{title: ...}'}</code>
              <code className={styles.codeMetadata}>{'{artist: ...}'}</code>
              <code className={styles.codeMetadata}>{'{key: C}'}</code>
              <code className={styles.codeMetadata}>{'{tempo: 120}'}</code>
            </div>
            <div className={styles.helpSection}>
              <strong className={styles.labelDirective}>Sections:</strong>
              <code className={styles.codeDirective}>{'{start_of_verse: Strofa 1}'}</code>
              <code className={styles.codeDirective}>{'{end_of_verse}'}</code>
              <code className={styles.codeDirective}>{'{start_of_chorus}'}</code>
              <code className={styles.codeDirective}>{'{end_of_chorus}'}</code>
            </div>
            <div className={styles.helpSection}>
              <strong className={styles.labelChord}>Chords:</strong>
              <code className={styles.codeChord}>[C]</code>
              <code className={styles.codeChord}>[Am]</code>
              <code className={styles.codeChord}>[G7]</code>
              <code className={styles.codeChord}>[C/G]</code>
            </div>
          </div>
        </div>
      )}

      {/* Monaco Editor */}
      <div style={{ flex: 1, minHeight: '500px' }}>
        <Editor
          height="500px"
          language={CHORDPRO_LANGUAGE_ID}
          theme={CHORDPRO_THEME_ID}
          value={value}
          onChange={handleChange}
          beforeMount={handleBeforeMount}
          onMount={handleMount}
          options={{
            minimap: { enabled: false },
            folding: true,
            foldingStrategy: 'auto',
            showFoldingControls: 'always',
            fontSize: 15,
            lineHeight: 1.6,
            fontFamily: "'Courier New', Courier, monospace",
            wordWrap: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            renderLineHighlight: 'line',
            overviewRulerLanes: 0,
            hideCursorInOverviewRuler: true,
            scrollbar: {
              verticalScrollbarSize: 8,
              horizontalScrollbarSize: 8,
            },
            padding: { top: 12, bottom: 12 },
            suggest: {
              showIcons: true,
            },
          }}
        />
      </div>

    </div>
  );
}
