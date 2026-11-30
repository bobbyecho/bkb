import { InspectorMissing } from './InspectorMissing';
import { StatusNote } from './ui/StatusNote';

// What the device panel says when the connected app has no Inspect: its runtime cannot be
// inspected (`reason`, one line with the full text on hover), or the SDK integration is missing.
export function InspectorOff({ reason }: { reason: string | undefined }): React.JSX.Element {
  if (!reason) return <InspectorMissing />;
  return (
    <StatusNote
      className="ui-status-note--danger ui-status-note--single-line"
      role="status"
      title={reason}
    >
      {reason}
    </StatusNote>
  );
}
