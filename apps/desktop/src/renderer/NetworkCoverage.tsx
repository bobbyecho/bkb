import type { NetworkCoverage as Coverage } from '@bkb/protocol';
import { adapterCoverage } from './network-image';
import { StatusNote } from './ui/StatusNote';

function unmatchedMessage(count: number): string {
  return (
    count +
    (count === 1 ? ' image load' : ' image loads') +
    ' reported by an image library matched no request, so ' +
    (count === 1 ? 'it is' : 'they are') +
    ' not listed. Loads served from a library cache make no request.'
  );
}

// What the app reported about how far image capture reaches: one line per image library the
// SDK detected (as the library entry says it, for example hooked or OkHttp level only) and
// the count of library reports that matched no request.
export function NetworkCoverage({
  coverage,
  unmatchedLoads,
}: {
  coverage: Coverage | undefined;
  unmatchedLoads: number;
}): React.JSX.Element | null {
  const adapters = adapterCoverage(coverage?.apis);
  if (!adapters.length && !unmatchedLoads) return null;
  return (
    <>
      {adapters.map((entry) => (
        <StatusNote key={entry.api} role="status">
          {entry.api}: {entry.reason}
        </StatusNote>
      ))}
      {unmatchedLoads > 0 && (
        <StatusNote role="status">{unmatchedMessage(unmatchedLoads)}</StatusNote>
      )}
    </>
  );
}
