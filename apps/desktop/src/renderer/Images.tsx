import { useImages } from './use-images';
import type { ImageSession } from '@bkb/protocol/images-workbench';
import { Button } from './ui/Button';
import { ActionGroup, PanelHeader, PanelSection, Disclosure } from './ui/Layout';
import { Field, SelectField } from './ui/Fields';
import { ImageBrowser } from './ImageBrowser';

export function Images({
  sessions,
  targetId,
}: {
  sessions: ImageSession[];
  targetId: string;
}): React.JSX.Element {
  const { session, selectProvider, error, operate, report } = useImages(sessions, targetId);
  return (
    <section className="images-view">
      <ImageHeader session={session} operate={operate} />
      {error && (
        <PanelSection>
          <p role="alert">{error}</p>
        </PanelSection>
      )}
      {!sessions.length ? (
        <PanelSection>
          <h2>
            {targetId === 'all' ? 'Select one app / runtime' : 'Image integration not connected'}
          </h2>
          <p>
            Use the App / runtime selector to choose a runtime with the optional BKB image
            integration. All-runtime views are reserved for logs.
          </p>
          <p>
            Install @bkb/sdk/images/babel in Babel and register @bkb/sdk/images/automatic before the
            first app render. RN Image/ImageBackground and Expo Image use the same setup. Explicit
            wrappers remain a fallback. Expo Go is unsupported.
          </p>
        </PanelSection>
      ) : (
        <>
          <ImageProviderPicker
            sessions={sessions}
            session={session}
            selectProvider={selectProvider}
          />
          {session && (
            <ImageBrowser
              key={session.provider.providerInstanceId}
              session={session}
              report={report}
            />
          )}
        </>
      )}
    </section>
  );
}

function ImageHeader({
  session,
  operate,
}: {
  session: ImageSession | undefined;
  operate: (action: 'start' | 'stop' | 'clear') => Promise<void>;
}): React.JSX.Element {
  return (
    <PanelHeader>
      <div>
        <h1>Images</h1>
        <p>Image lifecycle in the selected app runtime</p>
      </div>
      <ActionGroup>
        <Button
          variant="success"
          disabled={!session || !['idle', 'error'].includes(session.status)}
          onClick={() => {
            void operate('start');
          }}
        >
          Start image capture
        </Button>
        <Button
          variant="danger"
          disabled={!session || !['starting', 'active'].includes(session.status)}
          onClick={() => {
            void operate('stop');
          }}
        >
          Stop image capture
        </Button>
        <Button
          variant="danger"
          disabled={!session?.loads.length}
          onClick={() => {
            void operate('clear');
          }}
        >
          Clear image history
        </Button>
      </ActionGroup>
    </PanelHeader>
  );
}
function ImageProviderPicker({
  sessions,
  session,
  selectProvider,
}: {
  sessions: ImageSession[];
  session: ImageSession | undefined;
  selectProvider: (id: string) => void;
}): React.JSX.Element {
  return (
    <>
      <PanelSection>
        <Field>
          Image provider
          <SelectField
            aria-label="Image provider"
            value={session?.provider.providerInstanceId ?? ''}
            onChange={(event) => selectProvider(event.target.value)}
          >
            <option value="" disabled>
              Select provider
            </option>
            {sessions.map((entry) => (
              <option
                key={entry.provider.providerInstanceId}
                value={entry.provider.providerInstanceId}
              >
                {entry.provider.providerId} / {entry.provider.providerVersion} ({entry.status})
              </option>
            ))}
          </SelectField>
        </Field>
        {session && (
          <>
            <p role="status">{session.reason}</p>
          </>
        )}
      </PanelSection>
      {session && <ImageCoverage session={session} />}
    </>
  );
}

function ImageCoverage({ session }: { session: ImageSession }): React.JSX.Element {
  return (
    <Disclosure label="Capture details">
      <PanelSection>
        <p className="muted">
          {session.provider.instrumentation === 'babel-jsx'
            ? 'Configured Babel JSX capture covers transformed application files only. Dynamic createElement/require and dependency components are not observed.'
            : 'Explicit wrapper capture covers only components wrapped by the application.'}
        </p>
        <p className="muted">
          Coverage: {session.provider.coverage.join(', ')}. Fields are available only when observed.
          Retained loads: {session.loads.length}; evicted loads: {session.dropped}; missed events:{' '}
          {session.droppedEvents}.
        </p>
      </PanelSection>
    </Disclosure>
  );
}
