import type { AssetJob } from '@bkb/protocol/assets-workbench';
import type { useAssets } from './use-assets';
import { Button } from './ui/Button';
import { Field, SelectField } from './ui/Fields';
import { ActionGroup, PanelSection } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';

function AssetJobs({
  jobs,
  cancel,
}: {
  jobs: AssetJob[];
  cancel: (id: string) => Promise<void>;
}): React.JSX.Element {
  return (
    <>
      {jobs.map((job) => (
        <div className="asset-job" key={job.id}>
          <StatusBadge tone={job.status === 'failed' ? 'danger' : 'neutral'}>
            {job.status}
          </StatusBadge>
          <span>{job.phase}</span>
          {job.error && <p role={job.status === 'failed' ? 'alert' : 'status'}>{job.error}</p>}
          {job.status === 'running' && (
            <Button
              onClick={() => {
                void cancel(job.id);
              }}
            >
              Cancel asset job
            </Button>
          )}
        </div>
      ))}
    </>
  );
}
export function AssetSnapshots({
  assets,
}: {
  assets: ReturnType<typeof useAssets>;
}): React.JSX.Element {
  const selected = assets.state.snapshots.some((entry) => entry.id === assets.snapshotId);
  return (
    <PanelSection>
      <h2>Snapshots</h2>
      <p>
        Snapshots stay in this BKB session. Retains up to eight per workspace and 24 total, within a
        64 MiB report budget.
      </p>
      <Field>
        Asset snapshot
        <SelectField
          value={assets.snapshotId}
          onChange={(event) => assets.selectSnapshot(event.target.value)}
        >
          <option value="" disabled>
            Choose a snapshot
          </option>
          {assets.snapshotId && !selected && (
            <option value={assets.snapshotId}>Unavailable snapshot</option>
          )}
          {assets.state.snapshots.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.build.label} / {new Date(entry.createdAt).toLocaleTimeString()} /{' '}
              {entry.id.slice(0, 8)}
            </option>
          ))}
        </SelectField>
      </Field>
      <ActionGroup>
        <Button
          variant="danger"
          disabled={!selected}
          onClick={() => {
            void assets.forget();
          }}
        >
          Forget snapshot
        </Button>
      </ActionGroup>
      {!assets.state.snapshots.length && (
        <p>
          No imported snapshots. Choose a bkb-assets.json manifest or configure bundle generation.
        </p>
      )}
      <AssetJobs jobs={assets.state.jobs} cancel={assets.cancel} />
    </PanelSection>
  );
}
