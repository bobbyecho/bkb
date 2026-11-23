import { useState } from 'react';
import { Button } from './ui/Button';
import { PanelSection } from './ui/Layout';
import { INSPECTOR_SETUP } from './inspector-setup';

// Shown when the connected app reports no element inspector. The preview itself keeps
// working; only Inspect needs the SDK integration.
export function InspectorMissing(): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  return (
    <PanelSection aria-label="Inspector setup">
      <h2>Inspector is not active in this app</h2>
      <p>
        The app connected without the element inspector, so Inspect is off. Add the SDK setup, then
        reload the app.
      </p>
      <Button
        onClick={() => {
          void window.bkb.copyText(INSPECTOR_SETUP).then(() => setCopied(true));
        }}
      >
        {copied ? 'Setup copied' : 'Copy setup'}
      </Button>
    </PanelSection>
  );
}
