import { useState } from 'react';
import { ElementInspector } from './ElementInspector';
import type { AgentSnapshot, PreviewRequest } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { NativeControls } from './NativeControls';
import { usePreview } from './use-preview';
import { Button } from './ui/Button';
import { ActionGroup, PanelHeader, PanelSection, Stack, Disclosure } from './ui/Layout';
export function Preview({
  snapshot,
  selection,
  run,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const workspaceId = selection.project?.workspaceId ?? '';
  const target = snapshot.targets.find(
    (target) => target.id === selection.targetId && target.workspaceId === workspaceId,
  );
  const device = snapshot.devices.find((device) => device.id === selection.deviceId);
  const binding = target?.binding;
  const available =
    target?.status === 'connected' &&
    device?.status === 'connected' &&
    binding?.deviceId === device.id &&
    (device.platform === 'android' || device.kind === 'simulator');
  const request: PreviewRequest | undefined =
    available && binding
      ? {
          workspaceId,
          targetId: target.id,
          runtimeInstanceId: target.runtimeInstanceId,
          deviceId: device.id,
          bindingId: binding.id,
        }
      : undefined;
  const bindingControls = (
    <NativeControls
      snapshot={snapshot}
      workspaceId={workspaceId}
      targetId={selection.targetId}
      deviceId={selection.deviceId}
      run={run}
      bindingOnly
    />
  );
  return (
    <section className="preview-workspace" aria-label="Device preview">
      <PreviewHeader
        refresh={() => {
          void run(() => window.bkb.refreshDevices());
        }}
      />
      {request ? (
        <Disclosure label="Verified device and process">{bindingControls}</Disclosure>
      ) : (
        bindingControls
      )}
      {request ? (
        <PreviewSession
          key={JSON.stringify(request)}
          request={request}
          name={device?.name ?? request.deviceId}
        />
      ) : (
        <PanelSection>
          <p role="status">
            Choose one connected app/runtime and device, then verify device binding to start
            preview. Android emulator and physical devices, and booted Apple Simulators are
            supported.
          </p>
        </PanelSection>
      )}
    </section>
  );
}
function PreviewSession({
  request,
  name,
}: {
  request: PreviewRequest;
  name: string;
}): React.JSX.Element {
  const [inspecting, setInspecting] = useState(false);
  return inspecting ? (
    <ElementInspector request={request} close={() => setInspecting(false)} />
  ) : (
    <PreviewScreen request={request} name={name} inspect={() => setInspecting(true)} />
  );
}
function PreviewScreen({
  request,
  name,
  inspect,
}: {
  request: PreviewRequest;
  name: string;
  inspect: () => void;
}): React.JSX.Element {
  const preview = usePreview(request);
  return (
    <PanelSection aria-label="Screen capture">
      <ActionGroup>
        <Button onClick={inspect}>Inspect element</Button>
        <Button variant="success" disabled={preview.running} onClick={preview.start}>
          {preview.paused ? 'Resume preview' : 'Start preview'}
        </Button>
        <Button disabled={!preview.running} onClick={preview.pause}>
          Pause preview
        </Button>
        <Button
          variant="danger"
          disabled={!preview.running && !preview.frame && !preview.error}
          onClick={preview.stop}
        >
          Stop preview
        </Button>
      </ActionGroup>
      <p>
        Device screen · {name} · Read-only preview. The screen can include other apps and system UI.
      </p>
      <p role="status">
        {preview.running
          ? preview.frame
            ? 'Preview updating. Captures run sequentially with a one-second interval.'
            : 'Capturing the device screen…'
          : preview.paused
            ? 'Preview paused. The last captured frame may be outdated.'
            : 'Preview stopped. Start when you are ready to capture the screen.'}
      </p>
      {preview.error && <p role="alert">{preview.error}</p>}
      {preview.frame && <ScreenFrame frame={preview.frame} failed={preview.imageFailed} />}
      <p className="muted">
        Preview does not forward taps or keyboard input to the device. Use Inspect element to select
        components and open their source in your configured editor. Protected content may be blank.
      </p>
    </PanelSection>
  );
}
function ScreenFrame({
  frame,
  failed,
}: {
  frame: NonNullable<ReturnType<typeof usePreview>['frame']>;
  failed: () => void;
}): React.JSX.Element {
  return (
    <figure className="preview-frame">
      <img
        src={frame.image}
        width={frame.width}
        height={frame.height}
        alt="Captured device screen"
        onError={failed}
      />
      <figcaption>
        {frame.width} × {frame.height} pixels · Frame {frame.sequence} · Captured{' '}
        {new Date(frame.capturedAt).toLocaleTimeString()}
      </figcaption>
    </figure>
  );
}

function PreviewHeader({ refresh }: { refresh: () => void }): React.JSX.Element {
  return (
    <PanelHeader>
      <Stack>
        <h1>Preview</h1>
        <p>Periodic screen capture from the selected device.</p>
      </Stack>
      <Button onClick={refresh}>Refresh devices</Button>
    </PanelHeader>
  );
}
