import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import { highlightLine } from '../code-highlight';
import { operationError } from '../use-agent';

// A code block that looks like an editor: a title bar with the file name and a Copy button, the
// code with line numbers, and (for a change to a file) the added lines marked. Commands pass
// `prompt` instead of line numbers.
export interface CodeSnippetProps {
  label: string;
  // What the title bar says: a file name, or a control such as a package manager choice.
  header: ReactNode;
  code: string;
  // 1-based lines the reader has to add. Copy then copies only those.
  added?: number[];
  prompt?: string;
}

export function CodeSnippet({
  label,
  header,
  code,
  added,
  prompt,
}: CodeSnippetProps): React.JSX.Element {
  const [message, setMessage] = useState('');
  const lines = code.split('\n');
  const copy = async (text: string, done: string): Promise<void> => {
    try {
      await window.bkb.copyText(text);
      setMessage(done);
    } catch (error) {
      setMessage(operationError(error));
    }
  };
  const addedText = added?.map((number) => lines[number - 1]).join('\n');
  return (
    <figure className="ui-code" aria-label={label}>
      <div className="ui-code__bar">
        <div className="ui-code__title">{header}</div>
        <span className="ui-code__status" role="status">
          {message}
        </span>
        <Button
          size="compact"
          variant="ghost"
          onClick={() => void copy(addedText ?? code, 'Copied')}
        >
          <Icon name="copy" /> Copy
        </Button>
      </div>
      <pre className="ui-code__body" tabIndex={0}>
        <code>
          {lines.map((line, index) => (
            <CodeLine
              key={index}
              line={line}
              marker={prompt ?? String(index + 1)}
              added={!!added?.includes(index + 1)}
              dimmed={!!added && !added.includes(index + 1)}
            />
          ))}
        </code>
      </pre>
    </figure>
  );
}

function CodeLine({
  line,
  marker,
  added,
  dimmed,
}: {
  line: string;
  marker: string;
  added: boolean;
  dimmed: boolean;
}): React.JSX.Element {
  return (
    <span className="ui-code__line" data-added={added} data-dimmed={dimmed}>
      <span className="ui-code__marker" aria-hidden="true">
        {added ? '+' : marker}
      </span>
      <span>
        {highlightLine(line).map((token, index) => (
          <span key={index} data-token={token.kind}>
            {token.text}
          </span>
        ))}
      </span>
      {'\n'}
    </span>
  );
}
