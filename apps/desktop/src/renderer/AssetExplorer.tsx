import { useState } from 'react';
import type { Project } from '@bkb/protocol';
import { useBundleAssets } from './use-bundle-assets';
import { createViewState } from './use-view-state';
import { ExplorerBrowser } from './ExplorerBrowser';
import { Button } from './ui/Button';
import { Field, TextField, SelectField } from './ui/Fields';
import { PanelHeader, PanelSection, FieldGrid, ActionGroup, Disclosure } from './ui/Layout';

interface BundleOptions {
  entry: string;
  platform: 'android' | 'ios';
}
const useBundleOptions = createViewState<BundleOptions>(() => ({ entry: '', platform: 'android' }));
export function AssetExplorer({
  project,
  endpoint,
  platform,
}: {
  project: Project;
  endpoint: string;
  platform: 'android' | 'ios';
}): React.JSX.Element {
  const [options, setOptions] = useBundleOptions(
    JSON.stringify([project.workspaceId, endpoint, platform]),
    { entry: '', platform },
  );
  const assets = useBundleAssets({ workspaceId: project.workspaceId, endpoint, ...options });
  const inventory = assets.inventory;
  const error = assets.error || inventory?.error || inventory?.measurement?.reason;
  return (
    <section className="assets-view">
      <PanelHeader>
        <div>
          <h1>Assets</h1>
          <p>
            {project.name} · {options.platform === 'ios' ? 'iOS' : 'Android'} bundle
          </p>
        </div>
        <Button disabled={assets.busy} aria-busy={assets.busy} onClick={assets.refresh}>
          Refresh assets
        </Button>
      </PanelHeader>
      {assets.busy && (
        <PanelSection>
          <p role="status">
            {inventory?.status === 'ready' ? 'Checking asset sizes…' : 'Discovering bundle assets…'}
          </p>
        </PanelSection>
      )}
      {error && (
        <PanelSection>
          <p role="alert">
            {error} Check the Metro connection or adjust the bundle settings, then refresh.
          </p>
        </PanelSection>
      )}
      {inventory?.status === 'ready' && (
        <ExplorerBrowser
          key={inventory.id}
          workspaceId={project.workspaceId}
          inventory={inventory}
        />
      )}
      <Disclosure label="Bundle settings">
        <BundleSettings
          key={JSON.stringify(options)}
          options={options}
          busy={assets.busy}
          apply={setOptions}
        />
        <PanelSection>
          <p className="muted">
            {endpoint}
            {inventory?.source === 'metro-graph' ? ' · ' + inventory.entry : ''}. This development
            bundle graph lists referenced assets; it does not establish runtime use or production
            build size. File sizes cover authorized local files. Refresh updates this list without
            restarting Metro.
          </p>
        </PanelSection>
      </Disclosure>
    </section>
  );
}
function BundleSettings({
  options,
  busy,
  apply,
}: {
  options: BundleOptions;
  busy: boolean;
  apply: (options: BundleOptions) => void;
}): React.JSX.Element {
  const [draft, setDraft] = useState(options);
  return (
    <PanelSection>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <FieldGrid>
          <Field>
            Bundle entry
            <TextField
              value={draft.entry}
              placeholder="Detect from project"
              onChange={(event) => setDraft({ ...draft, entry: event.target.value })}
            />
          </Field>
          <Field>
            Bundle platform
            <SelectField
              value={draft.platform}
              onChange={(event) => {
                if (event.target.value === 'android' || event.target.value === 'ios')
                  setDraft({ ...draft, platform: event.target.value });
              }}
            >
              <option value="android">Android</option>
              <option value="ios">iOS</option>
            </SelectField>
          </Field>
        </FieldGrid>
        <ActionGroup>
          <Button type="submit" disabled={busy}>
            Apply bundle settings
          </Button>
        </ActionGroup>
      </form>
    </PanelSection>
  );
}
