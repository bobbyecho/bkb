import { Button } from './ui/Button';
import { TextField, SelectField } from './ui/Fields';
import { SettingRow } from './ui/SettingRow';
import { useState } from 'react';
import { z } from 'zod';
import { editorPreferencesSchema } from '@bkb/protocol';
import type { EditorPreferences } from '@bkb/protocol';
import { operationError } from './use-agent';

interface Props {
  editor: EditorPreferences;
  change: (editor: EditorPreferences) => void;
  report: (error: string) => void;
  // What is wrong with the arguments, shown on their row.
  error?: string;
}

function CustomEditorFields({ editor, change, report, error }: Props): React.JSX.Element {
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
    <>
      <SettingRow
        label="Editor executable"
        description="The absolute path of the program that opens a source file."
        error={browseError}
        stacked
      >
        <TextField
          aria-label="Editor executable"
          value={editor.executable}
          placeholder="/absolute/path/to/editor"
          onChange={(event) => {
            setBrowseError('');
            change({ ...editor, executable: event.target.value });
          }}
        />
        <Button
          type="button"
          onClick={() => {
            void browse();
          }}
        >
          Browse
        </Button>
      </SettingRow>
      <SettingRow
        label="Editor arguments"
        description={
          <>
            A JSON array of separate arguments. Use {'{file}'}, {'{line}'} and {'{column}'} for the
            source location. No shell command is evaluated.
          </>
        }
        error={error}
        stacked
      >
        <TextField
          aria-label="Editor arguments"
          monospace
          value={argumentsText}
          onChange={(event) => editArguments(event.target.value)}
        />
      </SettingRow>
    </>
  );
}

// The rows of one editor choice (the global one, or a project's own); the caller puts them on a
// SettingsCard.
export function EditorSettings(props: Props): React.JSX.Element {
  const { editor, change, report } = props;
  return (
    <>
      <SettingRow label="Preferred editor" description="Opens source files from Jump to code.">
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
      </SettingRow>
      {editor.kind === 'custom' && <CustomEditorFields {...props} />}
    </>
  );
}
