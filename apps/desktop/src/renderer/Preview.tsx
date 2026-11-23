import { useState } from 'react';
import { ElementInspector } from './ElementInspector';
import { LivePreview } from './LivePreview';
import type { AgentSnapshot, Device, PreviewRequest, Target } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { NativeControls } from './NativeControls';
import { usePreview } from './use-preview';
import { Button, IconButton } from './ui/Button';
import { InfoPopover } from './ui/InfoPopover';
import { ActionGroup, PanelSection } from './ui/Layout';
import { DeviceMenu } from './DeviceMenu';
import { InspectorMissing } from './InspectorMissing';
import { RefreshControl } from './RefreshControl';
import type { useRefresh } from './RefreshControl';
interface PreviewModel {
  workspaceId: string;
  target: Target | undefined;
  device: Device | undefined;
  request: PreviewRequest | undefined;
}

function previewModel(
  snapshot: AgentSnapshot,
  selection: ReturnType<typeof useSelection>,
): PreviewModel {
  const workspaceId = selection.project?.workspaceId ?? '';
  const target = snapshot.targets.find(
    (entry) => entry.id === selection.targetId && entry.workspaceId === workspaceId,
  );
  const device = snapshot.devices.find((entry) => entry.id === selection.deviceId);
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
  return { workspaceId, target, device, request };
}

type Mode = 'interact' | 'inspect';
type Refresh = ReturnType<typeof useRefresh>;

// The right-hand device panel: one bar (device, Reload, Inspect, menu, close) over the live
// screen. Problems show one short notice instead of a stack of controls.
export function Preview({
  snapshot,
  selection,
  run,
  refresh,
  close,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
  refresh: Refresh;
  close: () => void;
}): React.JSX.Element {
  const model = previewModel(snapshot, selection);
  const [mode, setMode] = useState<Mode>('interact');
  const hasInspector = !!model.target?.inspectorInstanceId;
  const inspecting = mode === 'inspect' && hasInspector;
  return (
    <section className="device-panel" aria-label="Device preview">
      <header className="device-bar">
        <div className="device-title">
          <strong>{model.device?.name ?? 'No device'}</strong>
          {model.target && <span>{model.target.name}</span>}
        </div>
        <RefreshControl state={refresh} />
        <Button
          size="compact"
          aria-pressed={inspecting}
          disabled={!model.request || !hasInspector}
          title="Inspect (⌘I). Escape returns to Interact."
          onClick={() => setMode(inspecting ? 'interact' : 'inspect')}
        >
          Inspect
        </Button>
        <DeviceMenu
          snapshot={snapshot}
          workspaceId={model.workspaceId}
          targetId={selection.targetId}
          deviceId={selection.deviceId}
          run={run}
        />
        <IconButton label="Close device panel" variant="ghost" size="compact" onClick={close}>
          <span aria-hidden="true">×</span>
        </IconButton>
      </header>
      <div className="device-body">
        {model.request && !hasInspector && <InspectorMissing />}
        {model.request ? (
          <PreviewSession
            key={JSON.stringify(model.request)}
            request={model.request}
            name={model.device?.name ?? model.request.deviceId}
            mode={inspecting ? 'inspect' : 'interact'}
            setMode={setMode}
          />
        ) : (
          <NoPreview snapshot={snapshot} model={model} selection={selection} run={run} />
        )}
      </div>
    </section>
  );
}

function NoPreview({
  snapshot,
  model,
  selection,
  run,
}: {
  snapshot: AgentSnapshot;
  model: PreviewModel;
  selection: ReturnType<typeof useSelection>;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  return (
    <NativeControls
      snapshot={snapshot}
      workspaceId={model.workspaceId}
      targetId={selection.targetId}
      deviceId={selection.deviceId}
      run={run}
      bindingOnly
    />
  );
}
function PreviewSession({
  request,
  name,
  mode,
  setMode,
}: {
  request: PreviewRequest;
  name: string;
  mode: Mode;
  setMode: (mode: Mode) => void;
}): React.JSX.Element {
  const [inspecting, setInspecting] = useState(false);
  const screenshot = inspecting ? (
    <ElementInspector request={request} close={() => setInspecting(false)} />
  ) : (
    <PreviewScreen request={request} name={name} inspect={() => setInspecting(true)} />
  );
  // Android streams live (emulator gRPC, physical scrcpy); Simulators keep screenshots.
  return request.deviceId.startsWith('android:') ? (
    <LivePreview
      request={request}
      name={name}
      fallback={screenshot}
      mode={mode}
      setMode={setMode}
    />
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
