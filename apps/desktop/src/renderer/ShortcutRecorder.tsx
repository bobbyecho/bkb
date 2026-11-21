import { Button } from './ui/Button';
import { ActionGroup } from './ui/Layout';
import { useRef } from 'react';
import { describeSourceShortcut } from '@bkb/protocol';
import type { SourceShortcut } from '@bkb/protocol';
import { useShortcutRecording } from './use-shortcut-recording';

interface Props {
  label: string;
  value: SourceShortcut;
  keyboardOnly?: boolean;
  purpose?: 'source' | 'refresh';
  change: (shortcut: SourceShortcut) => void;
}
type Recording = ReturnType<typeof useShortcutRecording>;

function RecordButton({
  label,
  keyboardOnly,
  recording,
}: {
  label: string;
  keyboardOnly: boolean;
  recording: Recording;
}): React.JSX.Element {
  const skipClick = useRef(false);
  return (
    <Button
      type="button"
      aria-label={`Record ${label.toLowerCase()}`}
      aria-pressed={recording.recording}
      onClick={() => {
        if (skipClick.current) {
          skipClick.current = false;
          return;
        }
        if (!recording.recording) void recording.start();
      }}
      onBlur={recording.cancel}
      onPointerDown={(event) => {
        if (!recording.recording || keyboardOnly) return;
        skipClick.current = event.button === 0;
        event.preventDefault();
        recording.record({ ...event, kind: 'mouse', button: event.button });
      }}
      onKeyDown={(event) => {
        if (!recording.recording) return;
        event.preventDefault();
        if (event.key === 'Escape') {
          recording.cancel();
          return;
        }
        if (
          event.repeat ||
          event.nativeEvent.isComposing ||
          ['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)
        )
          return;
        recording.record({ ...event, kind: 'keyboard', code: event.code });
      }}
    >
      {recording.recording
        ? keyboardOnly
          ? 'Press a key'
          : 'Press a key or click here'
        : 'Record shortcut'}
    </Button>
  );
}

export function ShortcutRecorder({
  label,
  value,
  keyboardOnly = false,
  purpose = 'source',
  change,
}: Props): React.JSX.Element {
  const recording = useShortcutRecording(keyboardOnly, change, purpose === 'refresh');
  return (
    <div className="shortcut-setting" role="group" aria-label={label}>
      <span>{label}</span>
      <ActionGroup>
        <code>{describeSourceShortcut(value)}</code>
        <RecordButton label={label} keyboardOnly={keyboardOnly} recording={recording} />
        {recording.recording && (
          <Button type="button" onClick={recording.cancel}>
            Cancel recording
          </Button>
        )}
      </ActionGroup>
      <p className="muted">
        {recording.recording
          ? 'Use a modified key or function key. Escape cancels.'
          : purpose === 'refresh'
            ? 'Reloads the selected runtime or broadcasts to the selected Metro.'
            : keyboardOnly
              ? 'Keyboard alternative for opening source.'
              : 'Applies inside the inspector preview.'}
      </p>
      {recording.error && <p role="alert">{recording.error}</p>}
    </div>
  );
}
