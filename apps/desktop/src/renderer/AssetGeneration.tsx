import type { Project } from '@bkb/protocol';
import type { AssetGenerate } from '@bkb/protocol/assets-workbench';
import { Button } from './ui/Button';
import { Field, TextField, SelectField } from './ui/Fields';
import { ActionGroup, PanelSection, Stack } from './ui/Layout';
import { useAssetGeneration } from './use-asset-generation';
import type { GenerationOptions } from './use-asset-generation';

function GenerationFields({
  input,
  configure,
  isExpo,
  chooseNode,
}: {
  input: GenerationOptions;
  configure: (change: Partial<GenerationOptions>) => void;
  isExpo: boolean;
  chooseNode: () => Promise<void>;
}): React.JSX.Element {
  return (
    <Stack>
      <Field>
        Node executable
        <TextField
          monospace
          value={input.node}
          onChange={(event) => configure({ node: event.target.value })}
        />
      </Field>
      <ActionGroup>
        <Button
          onClick={() => {
            void chooseNode();
          }}
        >
          Browse Node executable
        </Button>
      </ActionGroup>
      {isExpo ? (
        <p>Expo uses the entry configured by the project.</p>
      ) : (
        <Field>
          Bundle entry
          <TextField
            value={input.entry}
            onChange={(event) => configure({ entry: event.target.value })}
          />
        </Field>
      )}
      <Field>
        Bundle platform
        <SelectField
          value={input.platform}
          onChange={(event) =>
            configure({ platform: event.target.value === 'ios' ? 'ios' : 'android' })
          }
        >
          <option value="android">Android</option>
          <option value="ios">iOS</option>
        </SelectField>
      </Field>
      <Field>
        Build mode
        <SelectField
          value={input.dev ? 'development' : 'production'}
          onChange={(event) => configure({ dev: event.target.value === 'development' })}
        >
          <option value="production">Production</option>
          <option value="development">Development</option>
        </SelectField>
      </Field>
    </Stack>
  );
}
export function AssetGeneration({
  project,
  busy,
  generate,
}: {
  project: Project;
  busy: boolean;
  generate: (input: AssetGenerate) => Promise<void>;
}): React.JSX.Element {
  const settings = useAssetGeneration(project.workspaceId);
  return (
    <PanelSection>
      <h2>Generate bundle</h2>
      <p>
        Runs this project’s installed CLI and configuration. Choose a Node executable compatible
        with the project. Source files are preserved.
      </p>
      <GenerationFields
        input={settings.input}
        configure={settings.configure}
        isExpo={project.framework === 'expo'}
        chooseNode={settings.chooseNode}
      />
      <ActionGroup>
        <Button
          disabled={!settings.input.node || busy}
          onClick={() => {
            void settings.inspect();
          }}
        >
          Preview bundle command
        </Button>
        <Button
          variant="primary"
          disabled={!settings.matchingPreview || busy}
          onClick={() => {
            void generate(settings.input);
          }}
        >
          Generate bundle
        </Button>
      </ActionGroup>
      {settings.matchingPreview && (
        <pre aria-label="Bundle command preview">{settings.matchingPreview}</pre>
      )}
      {settings.error && <p role="alert">{settings.error}</p>}
    </PanelSection>
  );
}
