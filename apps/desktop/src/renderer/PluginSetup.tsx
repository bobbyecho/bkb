import type { AgentSnapshot, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { CopySnippet } from './ui/CopySnippet';
import { PanelSection } from './ui/Layout';
import type { PluginEntry } from './plugins';
import type { PluginState } from './plugin-state';

// How to turn a plugin on. Status comes from the running app, so this page also says what BKB
// sees: no app yet, or an app that does not report the plugin.
export function PluginSetup({
  entry,
  project,
  state,
  run,
}: {
  entry: PluginEntry;
  project: Project | undefined;
  state: PluginState;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const install = 'pnpm add -D ' + entry.packageName;
  const babel = "plugins: [['@bkb/core/babel', { bkbPlugins: ['" + entry.packageName + "'] }]],";
  return (
    <section className="plugin-setup" aria-label={entry.label + ' setup'}>
      <h1>{entry.label}</h1>
      <PanelSection>
        <p>{entry.summary}</p>
        <p role="status">
          {state === 'unknown'
            ? 'No app is connected, so BKB cannot tell whether the plugin is on.'
            : 'The connected app does not report ' + entry.label + '.'}
        </p>
      </PanelSection>
      <PanelSection>
        <h2>1. Install</h2>
        <CopySnippet label="install command" code={install} done="Copied." />
        <h2>2. Add it to the Babel plugin list</h2>
        <CopySnippet label="Babel option" code={babel} done="Copied." />
        <h2>3. Restart Metro and reload the app</h2>
        <p>BKB clears Metro&rsquo;s cache for you. Reload the app when Metro is back.</p>
        <Button
          disabled={!project}
          onClick={() => {
            if (project) void run(() => window.bkb.metroProcess(project.workspaceId, 'restart'));
          }}
        >
          Restart Metro
        </Button>
      </PanelSection>
    </section>
  );
}
