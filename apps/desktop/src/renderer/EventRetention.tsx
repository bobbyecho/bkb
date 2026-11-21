import { EVENT_RETENTION } from '@bkb/protocol';
import type { EventRetention as Retention } from '@bkb/protocol';
import { InfoPopover } from './ui/InfoPopover';

const MIB = 1024 ** 2;

export function EventRetention({ state }: { state: Retention | undefined }): React.JSX.Element {
  const retained = state?.retainedEvents ?? 0;
  const lost =
    (state?.evictedEvents ?? 0) + (state?.expiredEvents ?? 0) + (state?.oversizedEvents ?? 0);
  return (
    <InfoPopover
      title="Workspace event history"
      label={
        <>
          History {retained.toLocaleString('en-US')}
          {lost ? <span className="retention-lost"> · {lost} dropped</span> : null}
        </>
      }
    >
      <dl>
        <dt>Retained</dt>
        <dd>{retained}</dd>
        <dt>Evicted</dt>
        <dd>{state?.evictedEvents ?? 0}</dd>
        <dt>Expired</dt>
        <dd>{state?.expiredEvents ?? 0}</dd>
        <dt>Oversized</dt>
        <dd>{state?.oversizedEvents ?? 0}</dd>
      </dl>
      <p>
        Keeps up to {EVENT_RETENTION.workspaceEvents.toLocaleString('en-US')} events /{' '}
        {EVENT_RETENTION.workspaceBytes / MIB} MiB per workspace for{' '}
        {EVENT_RETENTION.lifetimeMs / 60000} minutes, and{' '}
        {EVENT_RETENTION.maxEvents.toLocaleString('en-US')} events /{' '}
        {EVENT_RETENTION.maxBytes / MIB} MiB in total. Clear removes the selected scope, ignoring
        search filters.
      </p>
    </InfoPopover>
  );
}
