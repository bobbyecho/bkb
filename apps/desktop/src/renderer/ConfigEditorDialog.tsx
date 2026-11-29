import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentSnapshot, PairingFileState, Project } from '@bkb/protocol';
import { configProblems } from './config-problems';
import type { EditorHandle } from './ConfigEditor';
import { operationError } from './use-agent';
import { Button } from './ui/Button';
import { ActionGroup } from './ui/Layout';
import { Icon } from './ui/Icon';
import { ModalDialog } from './ui/ModalDialog';
import { useNotify } from './ui/Notifications';
import { shortPath } from './metro-rows';

// CodeMirror is large, so it loads when the first dialog opens.
const ConfigEditor = lazy(() => import('./ConfigEditor'));

type Run = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;

function format(text: string): string | undefined {
  try {
    return JSON.stringify(JSON.parse(text), null, 2) + '\n';
  } catch {
    return undefined;
  }
}

function Problems({
  problems,
  reveal,
}: {
  problems: ReturnType<typeof configProblems>;
  reveal: (offset: number) => void;
}): React.JSX.Element {
  if (!problems.length)
    return (
      <p className="config-dialog__status" data-tone="ok" role="status">
        <Icon name="check" /> Valid. This file matches the bkb.config.json schema.
      </p>
    );
  return (
    <div className="config-dialog__problems" role="alert">
      <p className="config-dialog__status" data-tone="error">
        <Icon name="close" /> {problems.length === 1 ? '1 problem' : `${problems.length} problems`}
      </p>
      <ul>
        {problems.map((problem) => (
          <li key={`${problem.from}:${problem.message}`}>
            <Button variant="ghost" size="compact" onClick={() => reveal(problem.from)}>
              <span className="config-dialog__line">Line {problem.line}</span>
              {problem.message}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// The file's text as it is on disk when the dialog opens.
function useConfigText(workspaceId: string): {
  original: string | undefined;
  failure: string;
  setFailure: (message: string) => void;
} {
  const [original, setOriginal] = useState<string>();
  const [failure, setFailure] = useState('');
  useEffect(() => {
    let current = true;
    window.bkb.configText(workspaceId).then(
      (loaded) => current && setOriginal(loaded),
      (error: unknown) => current && setFailure(operationError(error)),
    );
    return () => {
      current = false;
    };
  }, [workspaceId]);
  return { original, failure, setFailure };
}

function EditorBar({
  problems,
  reveal,
  formatted,
  text,
  original,
  replace,
}: {
  problems: ReturnType<typeof configProblems>;
  reveal: (offset: number) => void;
  formatted: string | undefined;
  text: string;
  original: string | undefined;
  replace: (text: string) => void;
}): React.JSX.Element {
  return (
    <div className="config-dialog__bar">
      <Problems problems={problems} reveal={reveal} />
      <ActionGroup>
        <Button
          size="compact"
          disabled={!formatted || formatted === text}
          onClick={() => formatted && replace(formatted)}
        >
          Format
        </Button>
        <Button
          size="compact"
          disabled={original === undefined || text === original}
          onClick={() => original !== undefined && replace(original)}
        >
          Revert
        </Button>
      </ActionGroup>
    </div>
  );
}

// Writes the text through the agent, which checks it again before it touches the file.
function useSaveConfig(input: {
  project: Project;
  text: string;
  ready: boolean;
  run: Run;
  close: () => void;
  setFailure: (message: string) => void;
}): () => void {
  const notify = useNotify();
  const { project, text, ready, run, close, setFailure } = input;
  return () => {
    if (!ready) return;
    void run(async () => {
      try {
        const next = await window.bkb.writeConfig(project.workspaceId, text);
        notify('Saved to bkb.config.json.');
        close();
        return next;
      } catch (error) {
        setFailure(operationError(error));
        return null;
      }
    });
  };
}

function EditorHeader({
  project,
  file,
}: {
  project: Project;
  file: PairingFileState | undefined;
}): React.JSX.Element {
  return (
    <>
      <p className="config-dialog__where">
        <strong>{project.name}</strong>
        <span className="code" title={project.root}>
          {shortPath(project.root)}
        </span>
      </p>
      {file?.approval === 'pending' && (
        <p className="config-dialog__note">
          <Icon name="info" /> This file changed and waits for approval. Saving here approves its
          preflight commands.
        </p>
      )}
    </>
  );
}

function EditorBody({
  project,
  file,
  run,
  close,
  requestClose,
  setDirty,
}: {
  project: Project;
  file: PairingFileState | undefined;
  run: Run;
  close: () => void;
  requestClose: () => void;
  setDirty: (dirty: boolean) => void;
}): React.JSX.Element {
  const editor = useRef<EditorHandle>(null);
  const { original, failure, setFailure } = useConfigText(project.workspaceId);
  const [text, setText] = useState('');
  useEffect(() => setText(original ?? ''), [original]);
  const problems = useMemo(
    () => (original === undefined ? [] : configProblems(text)),
    [text, original],
  );
  const dirty = original !== undefined && text !== original;
  useEffect(() => setDirty(dirty), [dirty, setDirty]);
  const save = useSaveConfig({
    project,
    text,
    ready: dirty && !problems.length,
    run,
    close,
    setFailure,
  });
  const formatted = format(text);
  return (
    <div className="config-dialog">
      <EditorHeader project={project} file={file} />
      <div className="config-dialog__editor">
        {original === undefined ? (
          <p className="config-dialog__loading" role="status">
            {failure || 'Loading…'}
          </p>
        ) : (
          <Suspense fallback={<p className="config-dialog__loading">Loading editor…</p>}>
            <ConfigEditor
              handle={editor}
              value={original}
              problems={problems}
              onChange={setText}
              onSave={save}
            />
          </Suspense>
        )}
      </div>
      <EditorBar
        problems={problems}
        reveal={(offset) => editor.current?.reveal(offset)}
        formatted={formatted}
        text={text}
        original={original}
        replace={(next) => editor.current?.replace(next)}
      />
      {failure && original !== undefined && (
        <p className="config-dialog__status" data-tone="error" role="alert">
          {failure}
        </p>
      )}
      <ActionGroup className="ui-dialog__actions">
        <Button onClick={requestClose}>Cancel</Button>
        <Button variant="primary" disabled={!dirty || problems.length > 0} onClick={save}>
          Save
        </Button>
      </ActionGroup>
    </div>
  );
}

// Projects › View config: the project's bkb.config.json in an editor, checked against the schema
// as the owner types. Saving writes the file and approves its preflight commands.
export function ConfigEditorDialog({
  project,
  file,
  run,
  close,
}: {
  project: Project | undefined;
  file: PairingFileState | undefined;
  run: Run;
  close: () => void;
}): React.JSX.Element {
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const requestClose = (): void => {
    if (dirty) setAsking(true);
    else close();
  };
  return (
    <ModalDialog
      wide
      guarded={dirty}
      open={!!project}
      title="bkb.config.json"
      onClose={() => (project ? requestClose() : undefined)}
    >
      {project && (
        <EditorBody
          key={project.workspaceId}
          project={project}
          file={file}
          run={run}
          close={() => {
            setAsking(false);
            setDirty(false);
            close();
          }}
          requestClose={requestClose}
          setDirty={setDirty}
        />
      )}
      {asking && (
        <div className="config-dialog__discard" role="alertdialog" aria-label="Unsaved changes">
          <p>Discard your changes to bkb.config.json?</p>
          <ActionGroup>
            <Button autoFocus onClick={() => setAsking(false)}>
              Keep editing
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setAsking(false);
                setDirty(false);
                close();
              }}
            >
              Discard
            </Button>
          </ActionGroup>
        </div>
      )}
    </ModalDialog>
  );
}
