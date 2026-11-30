import { useState } from 'react';
import type { ComponentProps } from 'react';
import { ElementInspector } from './ElementInspector';
import { LivePreview, OfflineDevice } from './LivePreview';
import { inspectorSupport } from '@bkb/protocol';
import type { AgentSnapshot, Device, PreviewRequest, Target } from '@bkb/protocol';
import type { useSelection } from './use-selection';
import { usePreview } from './use-preview';
import { Button, IconButton } from './ui/Button';
import { Icon } from './ui/Icon';
import { SegmentedControl } from './ui/SegmentedControl';
import { ActionGroup, PanelSection } from './ui/Layout';
import { InspectorOff } from './InspectorOff';
import { ConnectCard } from './ConnectCard';
import { useConnectView } from './connect-progress';
import type { Connect } from './use-connect';
import { RefreshControl } from './RefreshControl';
import { DeviceMenu } from './DeviceMenu';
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

// The right-hand device panel: one bar (Interact | Inspect, Reload, close) over the live
// screen. Problems show one short notice instead of a stack of controls.
export function Preview({
  snapshot,
  selection,
  refresh,
  connect,
  close,
}: {
  snapshot: AgentSnapshot;
  selection: ReturnType<typeof useSelection>;
  refresh: Refresh;
  connect: Connect;
  close: () => void;
}): React.JSX.Element {
  const model = previewModel(snapshot, selection);
  const [mode, setMode] = useState<Mode>('interact');
  const [generation, setGeneration] = useState(0);
  const hasInspector = !!model.target?.inspectorInstanceId;
  const unsupported = unsupportedReason(model.target);
  const inspecting = mode === 'inspect' && hasInspector;
  const mirror = connect.device;
  const view = useConnectView({
    snapshot,
    workspaceId: model.workspaceId,
    device: mirror,
    connecting: connect.connecting,
    bound: !!model.request,
    failure: connect.failure,
  });
  // Recovery for a stuck inspector or screen: re-read the devices and the adb forwarding, then
  // open the stream and the inspector session again.
  const refreshDevice = (): void => {
    void window.bkb
      .refreshDevices()
      .catch(() => undefined)
      .finally(() => setGeneration((value) => value + 1));
  };
  const deviceKey = mirror?.id.startsWith('android:') ? mirror.id : undefined;
  const progress = <ConnectCard view={view} retry={connect.start} />;
  return (
    <section className="device-panel" aria-label="Device preview">
      <DeviceBar
        inspecting={inspecting}
        inspectDisabled={!model.request || !hasInspector}
        inspectTitle={unsupported ?? 'Inspect components (⌘K)'}
        setMode={setMode}
        menu={{
          canReset: !connect.disabled,
          canRefresh: !!mirror,
          canRebuild: !connect.disabled,
          resetMetro: connect.reset,
          refreshDevice,
          rebuildApp: connect.rebuild,
          canRunPreflight: !connect.disabled && connect.hasPreflight,
          runPreflight: connect.preflight,
        }}
        refresh={refresh}
        close={close}
      />
      <div className="device-body">
        {model.request && !hasInspector && <InspectorOff reason={unsupported} />}
        {!model.request && view.phase.kind === 'idle' && isOffline(model.target, mirror) ? (
          <NotConnected deviceName={mirror?.name} />
        ) : model.request || mirror?.id.startsWith('android:') ? (
          <PreviewSession
            key={`${generation}:${deviceKey ?? JSON.stringify(model.request)}`}
            request={model.request}
            deviceId={model.request?.deviceId ?? mirror?.id ?? ''}
            name={model.device?.name ?? mirror?.name ?? ''}
            mode={inspecting ? 'inspect' : 'interact'}
            setMode={setMode}
            inspectable={hasInspector}
            progress={progress}
          />
        ) : (
          <NoPreview />
        )}
      </div>
    </section>
  );
}

// Until an app is connected (and while no Connect is running) the mirrored screen would only
// be a picture that cannot be used, so the panel says what to do instead.
function isOffline(target: Target | undefined, mirror: { id: string } | undefined): boolean {
  return target?.status !== 'connected' && !!mirror?.id.startsWith('android:');
}

function NotConnected({ deviceName }: { deviceName: string | undefined }): React.JSX.Element {
  return (
    <OfflineDevice title="App not connected">
      Press <b className="device-offline__action">Connect</b> in the header to start Metro and open
      the app on {deviceName ?? 'this device'}. If you already run Metro yourself, attach it from
      Projects.
    </OfflineDevice>
  );
}

// Why Inspect is off for the connected app when the app's runtime is the reason, as opposed to
// an SDK integration that is missing.
function unsupportedReason(target: Target | undefined): string | undefined {
  if (!target) return undefined;
  const support = inspectorSupport(target.runtimeMetadata);
  return support.supported ? undefined : support.reason;
}

function DeviceBar({
  inspecting,
  inspectDisabled,
  inspectTitle,
  setMode,
  menu,
  refresh,
  close,
}: {
  inspecting: boolean;
  inspectDisabled: boolean;
  inspectTitle: string;
  setMode: (mode: Mode) => void;
  menu: ComponentProps<typeof DeviceMenu>;
  refresh: Refresh;
  close: () => void;
}): React.JSX.Element {
  return (
    <header className="device-bar">
      <SegmentedControl
        label="Preview mode"
        value={inspecting ? 'inspect' : 'interact'}
        onChange={setMode}
        options={[
          { value: 'interact', label: 'Interact', title: 'Use the device (⌘J or Esc)' },
          {
            value: 'inspect',
            label: 'Inspect',
            tone: 'accent',
            title: inspectTitle,
            disabled: inspectDisabled,
          },
        ]}
      />
      <div className="device-bar__actions">
        <DeviceMenu {...menu} />
        <RefreshControl state={refresh} />
        <IconButton label="Close device panel" variant="ghost" size="compact" onClick={close}>
          <Icon name="close" size={20} />
        </IconButton>
      </div>
    </header>
  );
}

function NoPreview(): React.JSX.Element {
  return (
    <p className="device-note" role="status">
      Select a device in the header to see its screen here.
    </p>
  );
}
function PreviewSession({
  request,
  deviceId,
  progress,
  name,
  mode,
  setMode,
  inspectable,
}: {
  request: PreviewRequest | undefined;
  deviceId: string;
  progress: React.ReactNode;
  name: string;
  mode: Mode;
  setMode: (mode: Mode) => void;
  inspectable: boolean;
}): React.JSX.Element | null {
  const [inspecting, setInspecting] = useState(false);
  const screenshot = !request ? null : inspecting ? (
    <ElementInspector request={request} close={() => setInspecting(false)} />
  ) : (
    <PreviewScreen request={request} inspect={() => setInspecting(true)} />
  );
  // Android streams live (emulator gRPC, physical scrcpy); Simulators keep screenshots.
  return deviceId.startsWith('android:') ? (
    <LivePreview
      request={request}
      deviceId={deviceId}
      name={name}
      progress={progress}
      fallback={screenshot}
      mode={mode}
      setMode={setMode}
      inspectable={inspectable}
    />
  ) : (
    screenshot
  );
}
function PreviewScreen({
  request,
  inspect,
}: {
  request: PreviewRequest;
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
