import { useState } from 'react';
import type { StorageIdentity, StorageKey } from '@bkb/protocol/storage-provider';
import { useStorageValue } from './use-storage';
import { Button } from './ui/Button';
import { Field, SelectField } from './ui/Fields';
import { ActionGroup, PanelSection } from './ui/Layout';
import { operationError } from './use-agent';

export function StorageDetail({
  scope,
  listingId,
  selected,
}: {
  scope: StorageIdentity;
  listingId: string;
  selected: StorageKey;
}): React.JSX.Element {
  const { value, error, refresh } = useStorageValue(scope, listingId, selected.id);
  const [format, setFormat] = useState('json');
  const [message, setMessage] = useState('');
  const preview = value?.status === 'found' ? value.preview : undefined;
  const text = preview
    ? formatStorageValue(
        preview.text,
        format === 'json' && !preview.truncated && preview.format === 'json',
      )
    : '';
  const copy = async (): Promise<void> => {
    if (!preview || preview.redacted || preview.truncated) return;
    try {
      await window.bkb.copyText(text);
      setMessage('Value copied.');
    } catch (error) {
      setMessage(operationError(error));
    }
  };
  return (
    <PanelSection aria-label="Storage value details">
      <h2>Storage value</h2>
      <h3 className="code path">{selected.label}</h3>
      <ActionGroup>
        <Button onClick={refresh}>Refresh value</Button>
        <Button
          disabled={!preview || preview.redacted || preview.truncated}
          onClick={() => {
            void copy();
          }}
        >
          Copy value
        </Button>
      </ActionGroup>
      {error && <p role="alert">{error}</p>}
      {!value && !error && <p role="status">Reading selected value…</p>}
      {value?.status === 'missing' && (
        <p role="status">Key no longer exists. Refresh the key list.</p>
      )}
      {value?.status === 'unavailable' && <p role="status">{value.reason}</p>}
      {preview && (
        <>
          <Field>
            Value format
            <SelectField
              aria-label="Value format"
              value={format}
              onChange={(event) => setFormat(event.target.value)}
            >
              <option value="raw">Raw</option>
              <option value="json">JSON (when valid)</option>
            </SelectField>
          </Field>
          {preview.redacted && <p role="status">Sensitive value redacted. Copy is unavailable.</p>}
          {preview.truncated && <p role="status">Value preview truncated. Copy is unavailable.</p>}
          <pre aria-label="Storage value preview">{text}</pre>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </PanelSection>
  );
}
function formatStorageValue(text: string, json: boolean): string {
  if (!json) return text;
  try {
    const value: unknown = JSON.parse(text);
    return JSON.stringify(value, null, 2);
  } catch {
    return text;
  }
}
