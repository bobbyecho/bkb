import type { AgentSnapshot, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { CopySnippet } from './ui/CopySnippet';
import { PanelSection } from './ui/Layout';
import type { PluginState } from './plugin-state';

const INSTALL = 'pnpm add -D @bkb/plugin-renders';
const BABEL = "plugins: [['@bkb/core/babel', { bkbPlugins: ['@bkb/plugin-renders'] }]],";

// How to turn Re-renders on. Status comes from the running app, so this page also says what
// BKB sees: no app yet, or an app that does not report the plugin.
export function PluginSetup({
  project,
  state,
  run,
}: {
  project: Project | undefined;
  state: PluginState;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  return (
    <section className="plugin-setup" aria-label="Re-renders setup">
      <h1>Re-renders</h1>
      <PanelSection>
        <p>
          Counts committed renders per component, with the changes that caused them. Tracking starts
          here, never on its own.
        </p>
        <p role="status">
          {state === 'unknown'
            ? 'No app is connected, so BKB cannot tell whether the plugin is on.'
            : 'The connected app does not report Re-renders.'}
        </p>
      </PanelSection>
      <PanelSection>
        <h2>1. Install</h2>
        <CopySnippet label="install command" code={INSTALL} done="Copied." />
        <h2>2. Add it to the Babel plugin list</h2>
        <CopySnippet label="Babel option" code={BABEL} done="Copied." />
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
