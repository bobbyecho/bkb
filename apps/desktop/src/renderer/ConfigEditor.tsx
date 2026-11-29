import { useEffect, useImperativeHandle, useRef } from 'react';
import type { Ref } from 'react';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import { HighlightStyle, bracketMatching, syntaxHighlighting } from '@codemirror/language';
import { lintGutter, setDiagnostics } from '@codemirror/lint';
import type { Diagnostic } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import type { ConfigProblem } from './config-problems';

export interface EditorHandle {
  // Moves the cursor to an offset and scrolls it into view.
  reveal: (offset: number) => void;
  replace: (text: string) => void;
}

// Colours come from the theme tokens, so the editor follows light and dark with the rest.
const highlight = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--info)' },
  { tag: tags.string, color: 'var(--success-text)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--warning-text)' },
  { tag: tags.punctuation, color: 'var(--secondary)' },
]);

const theme = EditorView.theme({
  '&': { color: 'var(--text)', backgroundColor: 'var(--code-surface)', height: '100%' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    fontSize: 'var(--text-body)',
    lineHeight: 'var(--line-code)',
  },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'var(--hover)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--hover)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'var(--text-selection)',
  },
  '.cm-cursor': { borderLeftColor: 'var(--text)' },
  '.cm-tooltip': {
    backgroundColor: 'var(--surface)',
    color: 'var(--text)',
    border: 'var(--border-thin) solid var(--divider)',
  },
  '.cm-diagnostic': { fontSize: 'var(--text-small)' },
});

const diagnosticsOf = (problems: ConfigProblem[]): Diagnostic[] =>
  problems.map((problem) => ({
    from: problem.from,
    to: Math.max(problem.to, problem.from + 1),
    severity: 'error',
    message: problem.message,
  }));

// The JSON editor of Projects › View config. It is loaded when the dialog first opens, so the
// rest of the app does not carry it. The problems come from the caller: one set of rules decides
// what is valid and what the agent will write.
export default function ConfigEditor({
  value,
  problems,
  onChange,
  onSave,
  handle,
}: {
  value: string;
  problems: ConfigProblem[];
  onChange: (text: string) => void;
  onSave: () => void;
  handle: Ref<EditorHandle>;
}): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);
  const callbacks = useRef({ onChange, onSave });
  callbacks.current = { onChange, onSave };
  useEffect(() => {
    if (!host.current) return undefined;
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          history(),
          bracketMatching(),
          lintGutter(),
          json(),
          syntaxHighlighting(highlight),
          theme,
          EditorView.contentAttributes.of({ 'aria-label': 'bkb.config.json' }),
          keymap.of([
            { key: 'Mod-s', run: () => (callbacks.current.onSave(), true) },
            indentWithTab,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = editor;
    return () => editor.destroy();
    // The editor is created once; later text arrives through the handle.
  }, []);
  useEffect(() => {
    const editor = view.current;
    if (editor) editor.dispatch(setDiagnostics(editor.state, diagnosticsOf(problems)));
  }, [problems]);
  useImperativeHandle(handle, () => ({
    reveal: (offset) => {
      const editor = view.current;
      if (!editor) return;
      const at = Math.min(offset, editor.state.doc.length);
      editor.dispatch({ selection: { anchor: at }, scrollIntoView: true });
      editor.focus();
    },
    replace: (text) => {
      const editor = view.current;
      editor?.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } });
    },
  }));
  return <div ref={host} className="config-editor" />;
}
