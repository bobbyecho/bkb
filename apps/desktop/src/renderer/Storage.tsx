import { SetupLink } from './navigation';
import { InfoPopover } from './ui/InfoPopover';
import { useState } from 'react';
import type { StorageSession } from '@bkb/protocol/storage-workbench';
import type { StorageKey } from '@bkb/protocol/storage-provider';
import { useStorageSessions, useStorageScope, useStorageKeys } from './use-storage';
import { StorageDetail } from './StorageDetail';
import { Button } from './ui/Button';
import { Field, TextField, SelectField } from './ui/Fields';
import { PanelHeader, PanelSection, FieldGrid, ActionGroup } from './ui/Layout';
import { InspectionPane } from './ui/InspectionPane';
import { SelectableRow } from './ui/SelectableRow';
import { createViewState } from './use-view-state';

export function Storage({
  workspaceId,
  targetId,
}: {
  workspaceId: string;
  targetId: string;
}): React.JSX.Element {
  const { sessions, error } = useStorageSessions(workspaceId);
  const [providerId, setProviderId] = useState('');
  const available = sessions.filter((session) => session.scope.targetId === targetId);
  const selected = providerId
    ? available.find((session) => session.provider.instanceId === providerId)
    : available.length === 1
      ? available[0]
      : undefined;
  return (
    <section className="storage-view">
      <PanelHeader>
        <div>
          <h1>Storage</h1>
        </div>
      </PanelHeader>
      {error && (
        <PanelSection>
          <p role="alert">{error}</p>
        </PanelSection>
      )}
      {!available.length ? (
        <PanelSection>
          <h2>
            {targetId === 'all' ? 'Select one app / runtime' : 'Storage integration not connected'}
          </h2>
          <p>
            {targetId === 'all'
              ? 'Storage is read per app. Select one in the header.'
              : 'This app has no BKB storage provider.'}
          </p>
          {targetId !== 'all' && <SetupLink />}
        </PanelSection>
      ) : (
        <>
          <PanelSection>
            <Field>
              Storage provider / namespace
              <SelectField
                aria-label="Storage provider / namespace"
                value={selected?.provider.instanceId ?? providerId}
                onChange={(event) => setProviderId(event.target.value)}
              >
                <option value="">Select provider</option>
                {providerId &&
                  !available.some((session) => session.provider.instanceId === providerId) && (
                    <option value={providerId}>Unavailable provider</option>
                  )}
                {available.map((session) => (
                  <option key={session.provider.instanceId} value={session.provider.instanceId}>
                    {session.provider.id} / {session.provider.namespace} ({session.provider.version}
                    , {session.status})
                  </option>
                ))}
              </SelectField>
            </Field>
          </PanelSection>
          {selected?.status === 'connected' ? (
            <StorageBrowser key={selected.provider.instanceId} session={selected} />
          ) : (
            <PanelSection>
              <p role="status">{selected?.reason ?? 'Select an available provider.'}</p>
            </PanelSection>
          )}
        </>
      )}
    </section>
  );
}
const useStoragePresentation = createViewState(() => ({ query: '', selectedId: '', offset: 0 }));
function StorageBrowser({ session }: { session: StorageSession }): React.JSX.Element {
  const scope = useStorageScope(session);
  const keys = useStorageKeys(scope);
  const [state, setState] = useStoragePresentation(JSON.stringify(scope));
  const filtered = keys.keys.filter((key) =>
    key.label.toLowerCase().includes(state.query.toLowerCase()),
  );
  const selected = keys.keys.find((key) => key.id === state.selectedId);
  const refresh = (): void => {
    setState((previous) => ({ ...previous, selectedId: '', offset: 0 }));
    keys.refresh();
  };
  return (
    <>
      <StorageFilters
        session={session}
        query={state.query}
        change={(query) => setState((previous) => ({ ...previous, query, offset: 0 }))}
        refresh={refresh}
        keys={keys}
        count={filtered.length}
      />
      <InspectionPane
        scope={'storage:' + JSON.stringify(scope)}
        label="Storage"
        selectedId={state.selectedId}
        listReady={!keys.loading}
        close={() => setState((previous) => ({ ...previous, selectedId: '' }))}
        list={
          <StorageKeyList
            keys={filtered}
            state={state}
            loading={keys.loading}
            select={(selectedId) => setState((previous) => ({ ...previous, selectedId }))}
            page={(offset) => setState((previous) => ({ ...previous, offset }))}
          />
        }
        detail={
          selected && keys.listingId ? (
            <StorageDetail
              key={selected.id + keys.listingId}
              scope={scope}
              listingId={keys.listingId}
              selected={selected}
            />
          ) : (
            <PanelSection>
              <p role="status">This key is unavailable in the current listing. Refresh keys.</p>
            </PanelSection>
          )
        }
      />
    </>
  );
}
function StorageKeyList({
  keys,
  state,
  loading,
  select,
  page,
}: {
  keys: StorageKey[];
  state: { selectedId: string; offset: number };
  loading: boolean;
  select: (id: string) => void;
  page: (offset: number) => void;
}): React.JSX.Element {
  return (
    <PanelSection>
      <h2>Storage keys</h2>
      {!loading && !keys.length && <p>No matching keys.</p>}
      {keys.slice(state.offset, state.offset + 50).map((key) => (
        <SelectableRow
          key={key.id}
          data-inspection-key={key.id}
          selected={key.id === state.selectedId}
          onClick={() => select(key.id)}
        >
          {key.label}
          {key.redacted ? ' (redacted)' : ''}
        </SelectableRow>
      ))}
      <ActionGroup>
        <Button disabled={!state.offset} onClick={() => page(Math.max(0, state.offset - 50))}>
          Previous keys
        </Button>
        <Button disabled={state.offset + 50 >= keys.length} onClick={() => page(state.offset + 50)}>
          Next keys
        </Button>
      </ActionGroup>
    </PanelSection>
  );
}
function StorageFilters({
  session,
  query,
  change,
  refresh,
  keys,
  count,
}: {
  session: StorageSession;
  query: string;
  change: (query: string) => void;
  refresh: () => void;
  keys: ReturnType<typeof useStorageKeys>;
  count: number;
}): React.JSX.Element {
  return (
    <PanelSection>
      <FieldGrid>
        <Field>
          Search storage keys
          <TextField type="search" value={query} onChange={(event) => change(event.target.value)} />
        </Field>
        <ActionGroup>
          <Button onClick={refresh}>Refresh keys</Button>
        </ActionGroup>
      </FieldGrid>
      <InfoPopover title="About storage reads" label="About">
        <p>
          {session.provider.enumeration === 'native-all-keys'
            ? 'This provider enumerates all native keys before applying the 1,000-key desktop limit.'
            : 'Provider-paged enumeration; the desktop retains at most 1,000 keys.'}{' '}
          Values are fetched only when selected. Reads are best effort, not an atomic snapshot.
        </p>
      </InfoPopover>
      {keys.loading && <p role="status">Loading storage keys…</p>}
      {keys.error && <p role="alert">{keys.error}</p>}
      <p>
        {count} matching {count === 1 ? 'key' : 'keys'}
        {keys.truncated ? '; listing incomplete or truncated' : ''}.
        {keys.updatedAt ? ' Refreshed ' + new Date(keys.updatedAt).toLocaleTimeString() + '.' : ''}
      </p>
    </PanelSection>
  );
}
