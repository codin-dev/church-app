import type { languages, editor } from 'monaco-editor';

export const CHORDPRO_LANGUAGE_ID = 'chordpro';

// Monarch tokenizer for ChordPro syntax
export const chordproLanguage: languages.IMonarchLanguage = {
  defaultToken: 'lyrics',

  metadata: [
    'title', 't', 'artist', 'a', 'key', 'tempo', 'time',
    'copyright', 'number', 'capo',
  ],

  sectionStart: [
    'start_of_verse', 'start_of_chorus', 'start_of_bridge',
    'start_of_intro', 'start_of_outro', 'start_of_instrumental',
    'start_of_tab',
  ],

  sectionEnd: [
    'end_of_verse', 'end_of_chorus', 'end_of_bridge',
    'end_of_intro', 'end_of_outro', 'end_of_instrumental',
    'end_of_tab',
  ],

  tokenizer: {
    root: [
      // Comments
      [/^#.*$/, 'comment'],

      // Directives: {start_of_verse: Label} or {end_of_verse}
      [/\{/, { token: 'delimiter.curly', next: '@directive' }],

      // Chords inline: [Am], [C/G], [G7sus4]
      [/\[[^\]]*\]/, 'chord'],

      // Everything else is lyrics
      [/./, 'lyrics'],
    ],

    directive: [
      // Section directives
      [/(start_of_\w+|end_of_\w+)/, {
        cases: {
          '@sectionStart': 'directive.section',
          '@sectionEnd': 'directive.section',
        },
      }],
      // Metadata directives
      [/(title|t|artist|a|key|tempo|time|copyright|number|capo)/, {
        cases: {
          '@metadata': 'directive.metadata',
        },
      }],
      // Unknown directives
      [/[a-zA-Z_]\w*/, 'directive.unknown'],
      // Colon separator and value
      [/:/, 'delimiter'],
      [/[^}]+/, 'directive.value'],
      // Closing brace
      [/\}/, { token: 'delimiter.curly', next: '@pop' }],
    ],
  },
};

// Language configuration (brackets, comments, etc.)
export const chordproLanguageConfig: languages.LanguageConfiguration = {
  brackets: [
    ['{', '}'],
    ['[', ']'],
  ],
  autoClosingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
  ],
  surroundingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
  ],
  comments: {
    lineComment: '#',
  },
};

// Custom theme rules for ChordPro tokens
export const chordproThemeRules: editor.ITokenThemeRule[] = [
  { token: 'chord', foreground: '10b981', fontStyle: 'bold' },
  { token: 'directive.metadata', foreground: '3b82f6', fontStyle: 'bold' },
  { token: 'directive.section', foreground: '8b5cf6', fontStyle: 'bold' },
  { token: 'directive.value', foreground: '6b7280' },
  { token: 'directive.unknown', foreground: 'f59e0b' },
  { token: 'delimiter.curly', foreground: '8b5cf6' },
  { token: 'delimiter', foreground: '6b7280' },
  { token: 'comment', foreground: '9ca3af', fontStyle: 'italic' },
  { token: 'lyrics', foreground: '1f2937' },
];

// Folding provider — collapse/expand between {start_of_*} and {end_of_*}
export const chordproFoldingProvider: languages.FoldingRangeProvider = {
  provideFoldingRanges: (model) => {
    const ranges: languages.FoldingRange[] = [];
    const lineCount = model.getLineCount();
    const startStack: number[] = [];

    for (let i = 1; i <= lineCount; i++) {
      const line = model.getLineContent(i).trim();
      if (/^\{start_of_\w+/.test(line)) {
        startStack.push(i);
      } else if (/^\{end_of_\w+/.test(line) && startStack.length > 0) {
        const start = startStack.pop()!;
        ranges.push({
          start,
          end: i,
          kind: 3 as unknown as languages.FoldingRangeKind, // Region
        });
      }
    }

    return ranges;
  },
};

// Auto-complete suggestions for directives
export const chordproCompletionProvider: languages.CompletionItemProvider = {
  triggerCharacters: ['{'],

  provideCompletionItems: (model, position) => {
    const lineContent = model.getLineContent(position.lineNumber);
    const charBefore = lineContent.substring(0, position.column - 1);

    // Only suggest after opening brace
    if (!charBefore.includes('{')) {
      return { suggestions: [] };
    }

    const word = model.getWordUntilPosition(position);
    const range = {
      startLineNumber: position.lineNumber,
      startColumn: word.startColumn,
      endLineNumber: position.lineNumber,
      endColumn: word.endColumn,
    };

    const metadataItems = [
      { label: 'title', insertText: 'title: $1}', detail: 'Song title' },
      { label: 'artist', insertText: 'artist: $1}', detail: 'Song artist' },
      { label: 'key', insertText: 'key: $1}', detail: 'Musical key' },
      { label: 'tempo', insertText: 'tempo: $1}', detail: 'BPM' },
      { label: 'time', insertText: 'time: $1}', detail: 'Time signature' },
      { label: 'copyright', insertText: 'copyright: $1}', detail: 'Copyright info' },
      { label: 'number', insertText: 'number: $1}', detail: 'Song number' },
      { label: 'capo', insertText: 'capo: $1}', detail: 'Capo position' },
    ];

    const sectionItems = [
      { label: 'start_of_verse', insertText: 'start_of_verse: $1}\n$2\n{end_of_verse}', detail: 'Verse section' },
      { label: 'start_of_chorus', insertText: 'start_of_chorus}\n$1\n{end_of_chorus}', detail: 'Chorus section' },
      { label: 'start_of_bridge', insertText: 'start_of_bridge}\n$1\n{end_of_bridge}', detail: 'Bridge section' },
      { label: 'start_of_intro', insertText: 'start_of_intro}\n$1\n{end_of_intro}', detail: 'Intro section' },
      { label: 'start_of_outro', insertText: 'start_of_outro}\n$1\n{end_of_outro}', detail: 'Outro section' },
      { label: 'start_of_instrumental', insertText: 'start_of_instrumental}\n$1\n{end_of_instrumental}', detail: 'Instrumental section' },
      { label: 'end_of_verse', insertText: 'end_of_verse}', detail: 'End verse' },
      { label: 'end_of_chorus', insertText: 'end_of_chorus}', detail: 'End chorus' },
      { label: 'end_of_bridge', insertText: 'end_of_bridge}', detail: 'End bridge' },
      { label: 'end_of_intro', insertText: 'end_of_intro}', detail: 'End intro' },
      { label: 'end_of_outro', insertText: 'end_of_outro}', detail: 'End outro' },
      { label: 'end_of_instrumental', insertText: 'end_of_instrumental}', detail: 'End instrumental' },
    ];

    // Monaco CompletionItemKind: 9=Property, 15=Snippet
    // CompletionItemInsertTextRule: 4=InsertAsSnippet
    const suggestions = [
      ...metadataItems.map((item) => ({
        label: item.label,
        kind: 9 as languages.CompletionItemKind,
        insertText: item.insertText,
        insertTextRules: 4 as languages.CompletionItemInsertTextRule,
        detail: item.detail,
        range,
      })),
      ...sectionItems.map((item) => ({
        label: item.label,
        kind: 15 as languages.CompletionItemKind,
        insertText: item.insertText,
        insertTextRules: 4 as languages.CompletionItemInsertTextRule,
        detail: item.detail,
        range,
      })),
    ];

    return { suggestions };
  },
};
