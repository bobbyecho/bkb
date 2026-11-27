import { Button } from './ui/Button';
import { SettingRow } from './ui/SettingRow';
import { Keycaps } from './ui/Keycap';
import { shortcutKeys } from './shortcut-keys';
import { useRef } from 'react';
import { describeSourceShortcut } from '@bkb/protocol';
import type { SourceShortcut } from '@bkb/protocol';
import { useShortcutRecording } from './use-shortcut-recording';

interface Props {
  label: string;
  description: string;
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
      data-shortcut-recording={recording.recording}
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
          ? 'Press a key…'
          : 'Press a key or click here…'
        : 'Record'}
    </Button>
  );
}

export function ShortcutRecorder({
  label,
  description,
  value,
  keyboardOnly = false,
  purpose = 'source',
  change,
}: Props): React.JSX.Element {
  const recording = useShortcutRecording(keyboardOnly, change, purpose === 'refresh');
  return (
    <SettingRow
      label={label}
      description={
        recording.recording ? 'Use a modified key or function key. Escape cancels.' : description
      }
      error={recording.error}
    >
      <Keycaps keys={shortcutKeys(value)} label={describeSourceShortcut(value)} />
      <RecordButton label={label} keyboardOnly={keyboardOnly} recording={recording} />
      {recording.recording && (
        <Button type="button" onClick={recording.cancel}>
          Cancel
        </Button>
      )}
    </SettingRow>
  );
}
