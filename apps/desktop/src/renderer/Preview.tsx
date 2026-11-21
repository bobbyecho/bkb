import { useState } from 'react';
import { ElementInspector } from './ElementInspector';
import { LivePreview } from './LivePreview';
import type { AgentSnapshot, PreviewRequest } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { NativeControls } from './NativeControls';
import { usePreview } from './use-preview';
import { Button } from './ui/Button';
import { InfoPopover } from './ui/InfoPopover';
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
          <p role="status">Select a device and app in the header, then verify the binding.</p>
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
  const screenshot = inspecting ? (
    <ElementInspector request={request} close={() => setInspecting(false)} />
  ) : (
    <PreviewScreen request={request} name={name} inspect={() => setInspecting(true)} />
  );
  // The Android Emulator streams live over gRPC; other devices keep screenshot preview.
  return request.deviceId.startsWith('android:emulator-') ? (
    <LivePreview request={request} name={name} fallback={screenshot} />
  ) : (
    screenshot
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
        {preview.running ? (
          <Button onClick={preview.pause}>Pause preview</Button>
        ) : (
          <Button variant="success" onClick={preview.start}>
            {preview.paused ? 'Resume preview' : 'Start preview'}
          </Button>
        )}
        {(preview.running || preview.frame || preview.error) && (
          <Button variant="danger" onClick={preview.stop}>
            Stop preview
          </Button>
        )}
        <InfoPopover title="About preview" label="About">
          <p>
            Screen of {name}, captured about once per second. It is read-only, can include other
            apps and system UI, and protected content may be blank.
          </p>
        </InfoPopover>
      </ActionGroup>
      <p role="status">
        {preview.running
          ? preview.frame
            ? 'Live'
            : 'Capturing the device screen…'
          : preview.paused
            ? 'Paused. The last frame may be outdated.'
            : 'Stopped.'}
      </p>
      {preview.error && <p role="alert">{preview.error}</p>}
      {preview.frame && <ScreenFrame frame={preview.frame} failed={preview.imageFailed} />}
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
      </Stack>
      <Button onClick={refresh}>Refresh devices</Button>
    </PanelHeader>
  );
}
