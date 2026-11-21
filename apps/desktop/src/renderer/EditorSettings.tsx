import { Button } from './ui/Button';
import { Field, TextField, SelectField } from './ui/Fields';
import { ActionGroup, Stack } from './ui/Layout';
import { useState } from 'react';
import { z } from 'zod';
import { editorPreferencesSchema } from '@bkb/protocol';
import type { EditorPreferences } from '@bkb/protocol';
import { operationError } from './use-agent';

interface Props {
  editor: EditorPreferences;
  change: (editor: EditorPreferences) => void;
  report: (error: string) => void;
}

function CustomEditorFields({ editor, change, report }: Props): React.JSX.Element {
  const [argumentsText, setArgumentsText] = useState(JSON.stringify(editor.arguments));
  const [browseError, setBrowseError] = useState('');
  async function browse(): Promise<void> {
    setBrowseError('');
    try {
      const executable = await window.bkb.chooseEditorExecutable();
      if (executable) change({ ...editor, executable });
    } catch (error) {
      setBrowseError(operationError(error));
    }
  }
  function editArguments(value: string): void {
    setArgumentsText(value);
    try {
      const parsed: unknown = JSON.parse(value);
      const args = z.array(z.string()).min(1).max(20).parse(parsed);
      change({ ...editor, arguments: args });
      report('');
    } catch {
      report('Enter 1 to 20 editor arguments as a JSON array of strings.');
    }
  }
  return (
    <Stack>
      <ActionGroup className="editor-path">
        <Field>
          Editor executable
          <TextField
            value={editor.executable}
            placeholder="/absolute/path/to/editor"
            onChange={(event) => {
              setBrowseError('');
              change({ ...editor, executable: event.target.value });
            }}
          />
        </Field>
        <Button
          type="button"
          onClick={() => {
            void browse();
          }}
        >
          Browse executable
        </Button>
      </ActionGroup>
      {browseError && <p role="alert">{browseError}</p>}
      <Field>
        Editor arguments
        <TextField
          monospace
          value={argumentsText}
          onChange={(event) => editArguments(event.target.value)}
        />
      </Field>
      <p className="muted">
        A JSON array of separate arguments. Use {'{file}'}, {'{line}'}, and {'{column}'} for the
        source location. No shell command is evaluated.
      </p>
    </Stack>
  );
}

export function EditorSettings(props: Props): React.JSX.Element {
  const { editor, change, report } = props;
  return (
    <Stack>
      <Field>
        Preferred editor
        <SelectField
          aria-label="Preferred editor"
          value={editor.kind}
          onChange={(event) => {
            const kind = editorPreferencesSchema.shape.kind.parse(event.target.value);
            report('');
            change({ kind, executable: '', arguments: ['--goto', '{file}:{line}:{column}'] });
          }}
        >
          <option value="vscode">Visual Studio Code</option>
          <option value="cursor">Cursor</option>
          <option value="windsurf">Windsurf</option>
          <option value="custom">Custom editor</option>
        </SelectField>
      </Field>
      {editor.kind === 'custom' && <CustomEditorFields {...props} />}
    </Stack>
  );
}
