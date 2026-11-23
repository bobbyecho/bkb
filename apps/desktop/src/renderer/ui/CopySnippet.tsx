import { useState } from 'react';
import { Button } from './Button';
import { operationError } from '../use-agent';

// A code snippet with a button that copies it, and a short status line after copying.
export function CopySnippet({
  label,
  code,
  done = 'Example copied.',
}: {
  label: string;
  code: string;
  done?: string;
}): React.JSX.Element {
  const [message, setMessage] = useState('');
  const copy = async (): Promise<void> => {
    try {
      await window.bkb.copyText(code);
      setMessage(done);
    } catch (error) {
      setMessage(operationError(error));
    }
  };
  return (
    <div className="ui-example">
      <pre>{code}</pre>
      <Button
        onClick={() => {
          void copy();
        }}
      >
        Copy {label}
      </Button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
