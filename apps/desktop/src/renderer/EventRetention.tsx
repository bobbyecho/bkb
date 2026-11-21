import { StatusNote } from './ui/StatusNote';
import { EVENT_RETENTION } from '@bkb/protocol';
import type { EventRetention as Retention } from '@bkb/protocol';
export function EventRetention({ state }: { state: Retention | undefined }): React.JSX.Element {
  return (
    <StatusNote role="status" aria-label="Workspace event retention">
      Workspace history: {state?.retainedEvents ?? 0} retained · {state?.evictedEvents ?? 0} evicted
      · {state?.expiredEvents ?? 0} expired · {state?.oversizedEvents ?? 0} oversized. Up to{' '}
      {EVENT_RETENTION.workspaceEvents.toLocaleString('en-US')} events /{' '}
      {EVENT_RETENTION.workspaceBytes / 1024 ** 2} MiB for {EVENT_RETENTION.lifetimeMs / 60000}{' '}
      minutes; shared limit {EVENT_RETENTION.maxEvents.toLocaleString('en-US')} events /{' '}
      {EVENT_RETENTION.maxBytes / 1024 ** 2} MiB. Clear follows the selected scope, before search
      filters.
    </StatusNote>
  );
}
