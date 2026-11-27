import { useState } from 'react';
import type { AgentSnapshot, MetroProcessState, Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { CodeSnippet } from './ui/CodeSnippet';
import { SegmentedControl } from './ui/SegmentedControl';
import { StatusBadge } from './ui/StatusBadge';
import { Step, Steps } from './ui/Steps';
import { installCommand, PACKAGE_MANAGERS } from '@bkb/protocol';
import { rememberedManager, remember } from './package-manager';
import type { PluginEntry } from './plugins';
import { setupWaitText } from './plugin-state';
import type { PluginState } from './plugin-state';

const BABEL_CONFIG = (packageName: string): string =>
  [
    'module.exports = {',
    '  // …your existing config',
    '  plugins: [',
    "    ['@bkbdev/core/babel', { bkbPlugins: ['" + packageName + "'] }],",
    '  ],',
    '};',
  ].join('\n');

// How to turn a plugin on. What BKB sees in the running app drives the status and the last
// step: the page is replaced by the tool as soon as the app reports the plugin.
export function PluginSetup({
  entry,
  project,
  state,
  metro,
  run,
}: {
  entry: PluginEntry;
  project: Project | undefined;
  state: PluginState;
  metro: MetroProcessState | undefined;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const [manager, setManager] = useState(rememberedManager);
  return (
    <section className="plugin-setup" aria-label={entry.label + ' setup'}>
      <p className="plugin-setup__summary">{entry.summary}</p>
      <p className="plugin-setup__status" role="status">
        <StatusBadge>{state === 'unknown' ? 'No app connected' : 'Not detected'}</StatusBadge>
        {state === 'unknown'
          ? 'BKB cannot tell whether the plugin is on without a connected app.'
          : 'The connected app does not report ' + entry.label + '.'}
      </p>
      <Steps>
        <Step title="Install">
          <CodeSnippet
            label="Install command"
            prompt="$"
            code={installCommand(manager, entry.packageName)}
            header={
              <SegmentedControl
                label="Package manager"
                value={manager}
                onChange={(next) => {
                  setManager(next);
                  remember(next);
                }}
                options={PACKAGE_MANAGERS.map((value) => ({ value, label: value }))}
              />
            }
          />
        </Step>
        <Step title="Add it to babel.config.js">
          <CodeSnippet
            label="Babel configuration"
            header="babel.config.js"
            code={BABEL_CONFIG(entry.packageName)}
            added={[4]}
          />
          <p>Already listing @bkbdev/core/babel? Add the package to its bkbPlugins list instead.</p>
        </Step>
        <Step title="Restart Metro, then reload the app">
          <p>BKB clears Metro&rsquo;s cache for you.</p>
          <Button
            disabled={!project || metro?.status === 'starting'}
            onClick={() => {
              if (project) void run(() => window.bkb.metroProcess(project.workspaceId, 'restart'));
            }}
          >
            Restart Metro
          </Button>
        </Step>
        <Step
          title={'Done when the app reports ' + entry.label}
          state="waiting"
          aside={setupWaitText(state, metro)}
        >
          <p>This page switches to the tool by itself.</p>
        </Step>
      </Steps>
    </section>
  );
}
