import { useId } from 'react';
import type { AgentSnapshot } from '@bkb/protocol';
import { IconButton } from './ui/Button';
import { NativeControls } from './NativeControls';

// The "⋯" menu of the device panel: the manual device and process verification and what
// the preview does. Verification normally happens by itself after Connect.
export function DeviceMenu({
  snapshot,
  workspaceId,
  targetId,
  deviceId,
  run,
}: {
  snapshot: AgentSnapshot;
  workspaceId: string;
  targetId: string;
  deviceId: string;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const id = useId();
  return (
    <>
      <IconButton label="More device options" variant="ghost" size="compact" popoverTarget={id}>
        <span aria-hidden="true">⋯</span>
      </IconButton>
      <div
        id={id}
        className="ui-popover device-menu"
        popover="auto"
        role="dialog"
        aria-label="Device options"
      >
        <NativeControls
          snapshot={snapshot}
          workspaceId={workspaceId}
          targetId={targetId}
          deviceId={deviceId}
          run={run}
          bindingOnly
        />
        <h2>About the preview</h2>
        <p>
          A live mirror of the selected device. Interact sends clicks, drags and typing to it.
          Inspect outlines the component under the pointer, click selects it and the source gesture
          opens it in your editor. It can show other apps and system UI.
        </p>
      </div>
    </>
  );
}
