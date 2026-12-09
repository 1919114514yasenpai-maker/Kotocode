import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as Y from 'yjs';
import type { Awareness } from 'y-protocols/awareness';
import { yCollab } from 'y-codemirror.next';
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
  highlightActiveLine,
  hoverTooltip,
} from '@codemirror/view';
import {
  defaultKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  foldGutter,
  indentOnInput,
  syntaxHighlighting,
  defaultHighlightStyle,
  bracketMatching,
  foldKeymap,
  StreamLanguage,
} from '@codemirror/language';
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  closeCompletion,
  completionKeymap,
  completionStatus,
  startCompletion,
} from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { linter, lintGutter, lintKeymap } from '@codemirror/lint';
import { javascript } from '@codemirror/lang-javascript';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { php } from '@codemirror/lang-php';
import { go } from '@codemirror/lang-go';
import { sass } from '@codemirror/lang-sass';
import { less } from '@codemirror/lang-less';
import { vue } from '@codemirror/lang-vue';
import {
  csharp,
  kotlin,
  dart,
  scala,
  objectiveCpp,
  shader,
} from '@codemirror/legacy-modes/mode/clike';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { cmake } from '@codemirror/legacy-modes/mode/cmake';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { crystal } from '@codemirror/legacy-modes/mode/crystal';
import { perl } from '@codemirror/legacy-modes/mode/perl';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { r } from '@codemirror/legacy-modes/mode/r';
import { julia } from '@codemirror/legacy-modes/mode/julia';
import { haskell } from '@codemirror/legacy-modes/mode/haskell';
import { oCaml, fSharp } from '@codemirror/legacy-modes/mode/mllike';
import { clojure } from '@codemirror/legacy-modes/mode/clojure';
import { erlang } from '@codemirror/legacy-modes/mode/erlang';
import { scheme } from '@codemirror/legacy-modes/mode/scheme';
import { groovy } from '@codemirror/legacy-modes/mode/groovy';
import { coffeeScript } from '@codemirror/legacy-modes/mode/coffeescript';
import { d } from '@codemirror/legacy-modes/mode/d';
import { pascal } from '@codemirror/legacy-modes/mode/pascal';
import { fortran } from '@codemirror/legacy-modes/mode/fortran';
import { vb } from '@codemirror/legacy-modes/mode/vb';
import { swift } from '@codemirror/legacy-modes/mode/swift';
import { stylus } from '@codemirror/legacy-modes/mode/stylus';
import { pug } from '@codemirror/legacy-modes/mode/pug';
import { protobuf } from '@codemirror/legacy-modes/mode/protobuf';
import { nginx } from '@codemirror/legacy-modes/mode/nginx';
import { verilog } from '@codemirror/legacy-modes/mode/verilog';
import { vhdl } from '@codemirror/legacy-modes/mode/vhdl';
import { diff } from '@codemirror/legacy-modes/mode/diff';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { wast } from '@codemirror/legacy-modes/mode/wast';
import { oneDark } from '@codemirror/theme-one-dark';
import { detectLanguage, type EditorLanguage } from '../core/vfs';
import {
  createHoverTooltip,
  createWorkspaceCompletionSource,
  runSyntaxDiagnostics,
  type WorkspaceFileInfo,
} from '../editor/intellisense';

export interface EditorCursorInfo {
  line: number;
  column: number;
  selectedChars: number;
  problemCount: number;
}

export interface CodeEditorHandle {
  goToLine: (line: number) => void;
  openFind: () => void;
  triggerCompletion: () => void;
  focus: () => void;
}

interface CodeEditorPaneProps {
  fileId: string;
  filePath: string;
  languageOverride?: EditorLanguage;
  yText: Y.Text;
  awareness: Awareness;
  theme: 'dark' | 'light';
  wordWrap: boolean;
  fontSize: number;
  getWorkspaceFiles: () => WorkspaceFileInfo[];
  onCursorChange?: (info: EditorCursorInfo) => void;
  onDocChange?: (content: string) => void;
}

function getLanguageExtension(lang: EditorLanguage) {
  switch (lang) {
    case 'typescript':
      return javascript({ typescript: true, jsx: false });
    case 'tsx':
      return javascript({ typescript: true, jsx: true });
    case 'javascript':
      return javascript({ typescript: false, jsx: false });
    case 'jsx':
      return javascript({ typescript: false, jsx: true });
    case 'html':
      return html({ autoCloseTags: true, matchClosingTags: true });
    case 'vue':
      return vue({ base: html({ autoCloseTags: true, matchClosingTags: true }) });
    case 'css':
      return css();
    case 'scss':
      return sass({ indented: false });
    case 'sass':
      return sass({ indented: true });
    case 'less':
      return less();
    case 'stylus':
      return StreamLanguage.define(stylus);
    case 'pug':
      return StreamLanguage.define(pug);
    case 'json':
      return json();
    case 'markdown':
      return markdown();
    case 'xml':
      return xml();
    case 'c':
    case 'cpp':
      return cpp();
    case 'csharp':
      return StreamLanguage.define(csharp);
    case 'rust':
      return rust();
    case 'go':
      return go();
    case 'java':
      return java();
    case 'kotlin':
      return StreamLanguage.define(kotlin);
    case 'swift':
      return StreamLanguage.define(swift);
    case 'dart':
      return StreamLanguage.define(dart);
    case 'scala':
      return StreamLanguage.define(scala);
    case 'objectivec':
      return StreamLanguage.define(objectiveCpp);
    case 'd':
      return StreamLanguage.define(d);
    case 'pascal':
      return StreamLanguage.define(pascal);
    case 'fortran':
      return StreamLanguage.define(fortran);
    case 'shader':
      return StreamLanguage.define(shader);
    case 'wast':
      return StreamLanguage.define(wast);
    case 'python':
      return python();
    case 'php':
      return php();
    case 'ruby':
      return StreamLanguage.define(ruby);
    case 'crystal':
      return StreamLanguage.define(crystal);
    case 'perl':
      return StreamLanguage.define(perl);
    case 'lua':
      return StreamLanguage.define(lua);
    case 'r':
      return StreamLanguage.define(r);
    case 'julia':
      return StreamLanguage.define(julia);
    case 'haskell':
      return StreamLanguage.define(haskell);
    case 'ocaml':
      return StreamLanguage.define(oCaml);
    case 'fsharp':
      return StreamLanguage.define(fSharp);
    case 'clojure':
      return StreamLanguage.define(clojure);
    case 'erlang':
      return StreamLanguage.define(erlang);
    case 'scheme':
      return StreamLanguage.define(scheme);
    case 'groovy':
      return StreamLanguage.define(groovy);
    case 'coffeescript':
      return StreamLanguage.define(coffeeScript);
    case 'vb':
      return StreamLanguage.define(vb);
    case 'sql':
      return sql();
    case 'shell':
      return StreamLanguage.define(shell);
    case 'powershell':
      return StreamLanguage.define(powerShell);
    case 'dockerfile':
      return StreamLanguage.define(dockerFile);
    case 'cmake':
      return StreamLanguage.define(cmake);
    case 'yaml':
      return yaml();
    case 'toml':
      return StreamLanguage.define(toml);
    case 'ini':
      return StreamLanguage.define(properties);
    case 'protobuf':
      return StreamLanguage.define(protobuf);
    case 'nginx':
      return StreamLanguage.define(nginx);
    case 'verilog':
      return StreamLanguage.define(verilog);
    case 'vhdl':
      return StreamLanguage.define(vhdl);
    case 'diff':
      return StreamLanguage.define(diff);
    case 'latex':
      return StreamLanguage.define(stex);
    case 'plaintext':
    default:
      return [];
  }
}

const lightEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#ffffff',
      color: '#0f172a',
      height: '100%',
    },
    '.cm-gutters': {
      backgroundColor: '#f8fafc',
      color: '#64748b',
      borderRight: '1px solid #e2e8f0',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(59, 130, 246, 0.06)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(59, 130, 246, 0.1)',
      color: '#1e293b',
    },
    '&.cm-focused .cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(37, 99, 235, 0.18)',
    },
  },
  { dark: false },
);

const darkEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#0d1117',
      height: '100%',
    },
    '.cm-gutters': {
      backgroundColor: '#0d1117',
      borderRight: '1px solid #1e293b',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(59, 130, 246, 0.07)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(59, 130, 246, 0.12)',
    },
  },
  { dark: true },
);

const QUICK_SYMBOLS = [
  { label: 'Tab', insert: '  ' },
  { label: '{ }', insert: '{}', cursorOffset: -1 },
  { label: '( )', insert: '()', cursorOffset: -1 },
  { label: '[ ]', insert: '[]', cursorOffset: -1 },
  { label: '=>', insert: ' => ' },
  { label: ';', insert: ';' },
  { label: '=', insert: ' = ' },
  { label: '"', insert: '""', cursorOffset: -1 },
  { label: "'", insert: "''", cursorOffset: -1 },
  { label: '< >', insert: '<>', cursorOffset: -1 },
  { label: '/', insert: '/' },
];

export const CodeEditorPane = React.forwardRef<CodeEditorHandle, CodeEditorPaneProps>(
  (
    {
      fileId,
      filePath,
      languageOverride,
      yText,
      awareness,
      theme,
      wordWrap,
      fontSize,
      getWorkspaceFiles,
      onCursorChange,
      onDocChange,
    },
    ref,
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const themeCompartment = useRef(new Compartment());
    const langCompartment = useRef(new Compartment());
    const wrapCompartment = useRef(new Compartment());
    const fontCompartment = useRef(new Compartment());
    const problemCountRef = useRef(0);

    const latestProps = useRef({
      filePath,
      languageOverride,
      getWorkspaceFiles,
      onCursorChange,
      onDocChange,
    });
    latestProps.current = {
      filePath,
      languageOverride,
      getWorkspaceFiles,
      onCursorChange,
      onDocChange,
    };

    const [showMobileBar] = useState(true);

    useImperativeHandle(ref, () => ({
      goToLine(line: number) {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(line, view.state.doc.lines));
        const lineInfo = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: lineInfo.from },
          scrollIntoView: true,
        });
        view.focus();
      },
      openFind() {
        const view = viewRef.current;
        if (!view) return;
        openSearchPanel(view);
        view.focus();
      },
      triggerCompletion() {
        const view = viewRef.current;
        if (!view) return;
        view.focus();
        startCompletion(view);
      },
      focus() {
        viewRef.current?.focus();
      },
    }));

    // Mount / rebind editor when fileId or yText changes
    useEffect(() => {
      const parent = containerRef.current;
      if (!parent) return;

      const lang = detectLanguage(
        latestProps.current.filePath,
        latestProps.current.languageOverride,
      );
      const undoManager = new Y.UndoManager(yText);

      const completionSource = createWorkspaceCompletionSource(
        () =>
          detectLanguage(
            latestProps.current.filePath,
            latestProps.current.languageOverride,
          ),
        () => latestProps.current.filePath,
        () => latestProps.current.getWorkspaceFiles(),
      );

      const hoverExt = hoverTooltip(
        createHoverTooltip(
          () =>
            detectLanguage(
              latestProps.current.filePath,
              latestProps.current.languageOverride,
            ),
          () => latestProps.current.filePath,
          () => latestProps.current.getWorkspaceFiles(),
        ),
      );

      const lintExt = linter(
        (view) => {
          const currentLang = detectLanguage(
            latestProps.current.filePath,
            latestProps.current.languageOverride,
          );
          const diags = runSyntaxDiagnostics(view, currentLang);
          problemCountRef.current = diags.length;
          const head = view.state.selection.main.head;
          const line = view.state.doc.lineAt(head);
          latestProps.current.onCursorChange?.({
            line: line.number,
            column: head - line.from + 1,
            selectedChars: Math.abs(
              view.state.selection.main.to - view.state.selection.main.from,
            ),
            problemCount: diags.length,
          });
          return diags;
        },
        { delay: 300 },
      );

      const state = EditorState.create({
        doc: yText.toString(),
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          foldGutter(),
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          indentOnInput(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          bracketMatching(),
          closeBrackets(),
          rectangularSelection(),
          crosshairCursor(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          lintGutter(),
          lintExt,
          hoverExt,
          autocompletion({
            activateOnTyping: true,
            activateOnTypingDelay: 40,
            override: [completionSource],
            maxRenderedOptions: 40,
          }),
          keymap.of([
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...foldKeymap,
            ...completionKeymap,
            ...lintKeymap,
            { key: 'Tab', run: acceptCompletion },
            indentWithTab,
          ]),
          langCompartment.current.of(getLanguageExtension(lang)),
          themeCompartment.current.of(
            theme === 'dark' ? [oneDark, darkEditorTheme] : [lightEditorTheme],
          ),
          wrapCompartment.current.of(wordWrap ? EditorView.lineWrapping : []),
          fontCompartment.current.of(
            EditorView.theme({
              '.cm-content': { fontSize: `${fontSize}px`, lineHeight: '1.6' },
              '.cm-gutters': { fontSize: `${Math.max(11, fontSize - 1)}px` },
            }),
          ),
          yCollab(yText, awareness, { undoManager }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              latestProps.current.onDocChange?.(update.state.doc.toString());

              // VS Code-style automatic completion on trigger characters (., /, <, :, @) and word typing
              const isUserInput = update.transactions.some(
                (tr) => tr.isUserEvent('input.type') || tr.isUserEvent('input'),
              );
              if (isUserInput) {
                let insertedText = '';
                update.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
                  insertedText += inserted.toString();
                });
                const isTriggerChar = /^[.\/<:@#]$/.test(insertedText);
                const isWordChar = /^[A-Za-z0-9_$]$/.test(insertedText);
                if (isTriggerChar) {
                  setTimeout(() => {
                    if (viewRef.current === update.view) {
                      closeCompletion(update.view);
                      startCompletion(update.view);
                    }
                  }, 15);
                } else if (isWordChar && completionStatus(update.state) === null) {
                  requestAnimationFrame(() => {
                    if (viewRef.current === update.view) {
                      startCompletion(update.view);
                    }
                  });
                }
              }
            }
            if (update.selectionSet || update.docChanged) {
              const main = update.state.selection.main;
              const line = update.state.doc.lineAt(main.head);
              latestProps.current.onCursorChange?.({
                line: line.number,
                column: main.head - line.from + 1,
                selectedChars: Math.abs(main.to - main.from),
                problemCount: problemCountRef.current,
              });
            }
          }),
          EditorView.contentAttributes.of({
            'aria-label': `${latestProps.current.filePath} コードエディタ`,
            autocapitalize: 'off',
            autocomplete: 'off',
            autocorrect: 'off',
            spellcheck: 'false',
          }),
        ],
      });

      const view = new EditorView({ state, parent });
      viewRef.current = view;

      const main = view.state.selection.main;
      const line = view.state.doc.lineAt(main.head);
      latestProps.current.onCursorChange?.({
        line: line.number,
        column: main.head - line.from + 1,
        selectedChars: 0,
        problemCount: 0,
      });

      return () => {
        undoManager.destroy();
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fileId, yText, awareness]);

    // Update language if filePath or languageOverride changes
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const lang = detectLanguage(filePath, languageOverride);
      view.dispatch({
        effects: langCompartment.current.reconfigure(getLanguageExtension(lang)),
      });
    }, [filePath, languageOverride]);

    // Update theme dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: themeCompartment.current.reconfigure(
          theme === 'dark' ? [oneDark, darkEditorTheme] : [lightEditorTheme],
        ),
      });
    }, [theme]);

    // Update word wrap dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: wrapCompartment.current.reconfigure(
          wordWrap ? EditorView.lineWrapping : [],
        ),
      });
    }, [wordWrap]);

    // Update font size dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: fontCompartment.current.reconfigure(
          EditorView.theme({
            '.cm-content': { fontSize: `${fontSize}px`, lineHeight: '1.6' },
            '.cm-gutters': { fontSize: `${Math.max(11, fontSize - 1)}px` },
          }),
        ),
      });
    }, [fontSize]);

    const insertQuickSymbol = (insert: string, cursorOffset = 0) => {
      const view = viewRef.current;
      if (!view) return;
      const { from, to } = view.state.selection.main;
      const nextPos = from + insert.length + cursorOffset;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: nextPos },
      });
      view.focus();
    };

    return (
      <div className="relative flex flex-col h-full w-full min-h-0">
        <div
          ref={containerRef}
          data-testid="code-editor-surface"
          className="flex-1 min-h-0 w-full overflow-hidden"
        />

        {/* Touch-friendly Quick Symbol Bar for iPhone / iPad / touch devices */}
        {showMobileBar && (
          <div className="md:hidden flex items-center gap-1 px-2 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#131820] overflow-x-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                const view = viewRef.current;
                if (view) {
                  view.focus();
                  startCompletion(view);
                }
              }}
              className="min-h-[36px] px-2.5 rounded-md bg-blue-600 text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              補完
            </button>
            {QUICK_SYMBOLS.map((sym) => (
              <button
                key={sym.label}
                type="button"
                onClick={() => insertQuickSymbol(sym.insert, sym.cursorOffset ?? 0)}
                className="min-h-[36px] min-w-[36px] px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-medium text-slate-700 dark:text-slate-200 active:bg-slate-200 dark:active:bg-slate-700 whitespace-nowrap shrink-0"
              >
                {sym.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  },
);

CodeEditorPane.displayName = 'CodeEditorPane';
