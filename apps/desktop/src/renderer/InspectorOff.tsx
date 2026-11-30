import { InspectorMissing } from './InspectorMissing';
import { PanelSection } from './ui/Layout';

// What the device panel says when the connected app has no Inspect: its runtime cannot be
// inspected (`reason`), or the SDK integration is missing.
export function InspectorOff({ reason }: { reason: string | undefined }): React.JSX.Element {
  if (!reason) return <InspectorMissing />;
  return (
    <PanelSection aria-label="Inspect availability">
      <h2>Inspect is off for this app</h2>
      <p>{reason}</p>
    </PanelSection>
  );
}
