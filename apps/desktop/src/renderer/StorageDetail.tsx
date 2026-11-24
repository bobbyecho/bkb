import { useState } from 'react';
import type { StorageKey, StorageRead } from '@bkb/protocol/storage-provider';
import { CopyButton, DetailPanel } from './ui/DetailPanel';
import { operationError } from './use-agent';

export function StorageDetail({
  selected,
  read,
  close,
}: {
  selected: StorageKey;
  read: StorageRead | undefined;
  close: () => void;
}): React.JSX.Element {
  const [message, setMessage] = useState('');
  const preview = read?.status === 'found' ? read.preview : undefined;
  const text = preview ? formatStorageValue(preview) : '';
  const copy = async (): Promise<void> => {
    try {
      await window.bkb.copyText(text);
      setMessage('Value copied.');
    } catch (error) {
      setMessage(operationError(error));
    }
  };
  const note = !read
    ? 'Reading value…'
    : read.status === 'missing'
      ? 'This key no longer exists.'
      : read.status === 'unavailable'
        ? read.reason
        : preview?.redacted
          ? 'Sensitive value redacted.'
          : preview?.truncated
            ? 'Value truncated to the preview size.'
            : message;
  return (
    <DetailPanel
      label="Value details"
      close={close}
      title={selected.label}
      actions={
        <CopyButton
          title="Copy the value"
          label="Copy value"
          disabled={!preview || preview.redacted || preview.truncated}
          onCopy={() => {
            void copy();
          }}
        />
      }
    >
      {preview && <pre aria-label="Value">{text}</pre>}
      {note && <p role="status">{note}</p>}
    </DetailPanel>
  );
}

function formatStorageValue(preview: { text: string; format: string; truncated: boolean }): string {
  if (preview.format !== 'json' || preview.truncated) return preview.text;
  try {
    return JSON.stringify(JSON.parse(preview.text), null, 2);
  } catch {
    return preview.text;
  }
}
