import type { ReactNode } from 'react';
import { DeviceTools } from './DeviceTools';

// The phone-shaped stage the device panel shows in place of a screen.
export function PlaceholderStage({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <div className="device-stage" data-mode="interact">
      <div className="live-screen">
        <div className="device-frame">
          <div className="device-screen">{children}</div>
        </div>
      </div>
      <DeviceTools disabled />
    </div>
  );
}

// A dark phone that says why there is no screen to show. It has no spinner: nothing is loading.
export function DeviceUnavailable({
  title,
  hint,
}: {
  title: string;
  hint: string;
}): React.JSX.Element {
  return (
    <PlaceholderStage>
      <div className="device-placeholder device-unavailable" role="status">
        <strong>{title}</strong>
        <span>{hint}</span>
      </div>
    </PlaceholderStage>
  );
}
