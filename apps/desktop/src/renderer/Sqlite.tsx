import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { LogEvent, SqliteFilesState, Target } from '@bkb/protocol';
import { EmptyState } from './ui/EmptyState';
import { SegmentedControl } from './ui/SegmentedControl';
import { ClearButton, PauseButton, Toolbar } from './ui/Toolbar';
import { DroppedNote } from './DroppedNote';
import { sendSqliteCommand } from './plugin-requests';
import { queryLogUnavailable, sqliteModel } from './sqlite-model';
import type { SqliteModel } from './sqlite-model';
import { clearFiles, watchFiles } from './sqlite-reads';
import { SqliteQueryLog } from './SqliteQueryLog';
import { SqliteTables } from './SqliteTables';

type View = 'tables' | 'log';

// What a paused view keeps showing: the statements up to the pause and the file copies as they
// were. Capture goes on; Resume shows everything that arrived meanwhile.
interface Frozen {
  statements: number;
  files: SqliteFilesState | undefined;
}

// The SQLite tool (decision 0012): Tables reads the app's databases through its own connections
// or from copies of their files; Query log lists every statement the plugin's adapters saw.
export function Sqlite({
  target,
  events,
  files,
  clear,
  dropped,
  connect,
}: {
  target: Target | undefined;
  events: LogEvent[];
  files: SqliteFilesState | undefined;
  clear: () => Promise<void>;
  dropped: number;
  connect: ReactNode;
}): React.JSX.Element {
  const [view, setView] = useState<View>('tables');
  const [query, setQuery] = useState('');
  const [frozen, setFrozen] = useState<Frozen | undefined>();
  // Clear copies the files again from revision 1, so Tables starts over after it.
  const [cleared, setCleared] = useState(0);
  const connected = target?.status === 'connected';
  // Snapshots bring a new target object each time; the watch follows the runtime itself.
  const runtime = target && connected ? target : undefined;
  const watchKey = runtime ? runtime.id + '\n' + runtime.runtimeInstanceId : '';
  useEffect(() => (runtime ? watchFiles(runtime) : undefined), [watchKey]);
  // The open connections come from retained events, which a busy app's other events can push
  // out of the bounded history before the tool opens (connections usually open at start-up).
  // Asking for the plugin's snapshot on open makes the list complete either way.
  useEffect(() => {
    if (runtime) void sendSqliteCommand(runtime, { operation: 'resync' }).catch(() => undefined);
  }, [watchKey]);
  const live = target ? sqliteModel(events, target) : undefined;
  const model = live && frozen ? pausedModel(live, frozen) : live;
  const shownFiles = frozen ? frozen.files : files;
  return (
    <section className="ui-tool-view sqlite-view" aria-label="SQLite">
      <DroppedNote count={dropped} what="SQLite events" />
      <SqliteToolbar
        view={view}
        setView={setView}
        query={query}
        setQuery={setQuery}
        paused={!!frozen}
        togglePause={
          target
            ? () =>
                setFrozen(frozen ? undefined : { statements: live?.statements.length ?? 0, files })
            : undefined
        }
        clear={
          connected
            ? () => void clearAll(target, clear).then(() => setCleared((count) => count + 1))
            : undefined
        }
      />
      {target && model ? (
        <SqliteBody
          cleared={cleared}
          view={view}
          target={target}
          model={model}
          files={shownFiles}
          query={query}
          resetSearch={() => setQuery('')}
        />
      ) : (
        <EmptyState icon="storage" title="No app connected" actions={connect}>
          Connect an app with the SQLite plugin to see its databases and statements.
        </EmptyState>
      )}
    </section>
  );
}

// Search, the Tables | Query log switch, Pause and Clear. An action without a handler is disabled.
function SqliteToolbar({
  view,
  setView,
  query,
  setQuery,
  paused,
  togglePause,
  clear,
}: {
  view: View;
  setView: (view: View) => void;
  query: string;
  setQuery: (query: string) => void;
  paused: boolean;
  togglePause: (() => void) | undefined;
  clear: (() => void) | undefined;
}): React.JSX.Element {
  return (
    <Toolbar
      search={{
        value: query,
        onChange: setQuery,
        label: view === 'tables' ? 'Search tables' : 'Search statements',
      }}
      segments={
        <SegmentedControl
          label="SQLite view"
          size="default"
          value={view}
          onChange={setView}
          options={[
            { value: 'tables', label: 'Tables' },
            { value: 'log', label: 'Query log' },
          ]}
        />
      }
      actions={
        <>
          <PauseButton
            pauses="updates"
            paused={paused}
            disabled={!togglePause}
            onToggle={() => togglePause?.()}
          />
          <ClearButton label="Clear" disabled={!clear} onClick={() => clear?.()} />
        </>
      }
    />
  );
}

function SqliteBody({
  cleared,
  view,
  target,
  model,
  files,
  query,
  resetSearch,
}: {
  cleared: number;
  view: View;
  target: Target;
  model: SqliteModel;
  files: SqliteFilesState | undefined;
  query: string;
  resetSearch: () => void;
}): React.JSX.Element {
  if (view === 'tables')
    return <SqliteTables key={cleared} target={target} model={model} files={files} query={query} />;
  return (
    <SqliteQueryLog
      target={target}
      statements={model.statements}
      unavailable={queryLogUnavailable(model)}
      query={query}
      resetSearch={resetSearch}
    />
  );
}

function pausedModel(live: SqliteModel, frozen: Frozen): SqliteModel {
  return { ...live, statements: live.statements.slice(0, frozen.statements) };
}

// Clear removes the query log's history, asks the plugin for its connections again (the history
// held them) and makes the agent copy the database files again.
async function clearAll(target: Target, clear: () => Promise<void>): Promise<void> {
  await clear();
  await Promise.all([
    sendSqliteCommand(target, { operation: 'resync' }).catch(() => undefined),
    clearFiles(target).catch(() => undefined),
  ]);
}
