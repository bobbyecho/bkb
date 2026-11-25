import { useImages } from './use-images';
import type { ImageSession } from '@bkb/protocol/images-workbench';
import { EmptyState } from './ui/EmptyState';
import { SelectField } from './ui/Fields';
import { StatusNote } from './ui/StatusNote';
import { ImageBrowser } from './ImageBrowser';

export function Images({
  sessions,
  targetId,
}: {
  sessions: ImageSession[];
  targetId: string;
}): React.JSX.Element {
  const { session, selectProvider, error, operate, pause, report } = useImages(sessions, targetId);
  return (
    <section className="ui-tool-view images-view" aria-label="Images">
      {error && <StatusNote role="alert">{error}</StatusNote>}
      {session ? (
        <ImageBrowser
          key={session.provider.providerInstanceId}
          session={session}
          report={report}
          pause={pause}
          clear={() => {
            void operate('clear');
          }}
          providers={
            sessions.length > 1 ? (
              <ImageProviderSelect
                sessions={sessions}
                session={session}
                selectProvider={selectProvider}
              />
            ) : null
          }
        />
      ) : (
        <EmptyState icon="image" title="No images yet">
          Images the app loads show up here once its image integration connects.
        </EmptyState>
      )}
    </section>
  );
}

function ImageProviderSelect({
  sessions,
  session,
  selectProvider,
}: {
  sessions: ImageSession[];
  session: ImageSession;
  selectProvider: (id: string) => void;
}): React.JSX.Element {
  return (
    <SelectField
      aria-label="Image provider"
      value={session.provider.providerInstanceId}
      onChange={(event) => selectProvider(event.target.value)}
    >
      {sessions.map((entry) => (
        <option key={entry.provider.providerInstanceId} value={entry.provider.providerInstanceId}>
          {entry.provider.providerId} / {entry.provider.providerVersion}
        </option>
      ))}
    </SelectField>
  );
}
