import type { NetworkCoverage } from '@bkb/protocol';
import { adapterCoverage } from './network-image';

function unmatchedNote(count: number): string {
  return (
    count +
    (count === 1 ? ' image load' : ' image loads') +
    ' reported by an image library matched no request, so ' +
    (count === 1 ? 'it is' : 'they are') +
    ' not listed. Loads served from a library cache make no request.'
  );
}

function devServerNote(count: number, origin: string): string {
  return (
    count +
    (count === 1 ? ' request' : ' requests') +
    ' to Metro (' +
    origin +
    ') ' +
    (count === 1 ? 'is' : 'are') +
    ' not listed: React Native’s developer tools made ' +
    (count === 1 ? 'it' : 'them') +
    ', not the app. Assets loaded from Metro stay in the list.'
  );
}

// What capture reaches, for the toolbar's info button: one line per image library the SDK
// detected (as the library entry says it, for example hooked or OkHttp level only), the library
// reports that matched no request and the Metro requests left out of the list. Empty when there
// is nothing to say.
export function coverageNotes({
  coverage,
  unmatchedLoads,
  devServerRequests,
  bundleOrigin,
}: {
  coverage: NetworkCoverage | undefined;
  unmatchedLoads: number;
  devServerRequests: number;
  bundleOrigin: string | undefined;
}): string[] {
  const notes = adapterCoverage(coverage?.apis).map((entry) => entry.api + ': ' + entry.reason);
  if (unmatchedLoads > 0) notes.push(unmatchedNote(unmatchedLoads));
  if (devServerRequests > 0 && bundleOrigin)
    notes.push(devServerNote(devServerRequests, bundleOrigin));
  return notes;
}

export function CoverageNotes({ notes }: { notes: string[] }): React.JSX.Element {
  return (
    <>
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </>
  );
}
