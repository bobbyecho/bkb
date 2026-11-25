import { useState } from 'react';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { PreferencesEditor } from './PreferencesEditor';
import { PreferencesShortcuts } from './PreferencesShortcuts';
import { PreferencesDevice, PreferencesGeneral, PreferencesMemory } from './PreferencesBasics';
import { Button } from './ui/Button';
import { Tabs } from './ui/Tabs';
import { useNavigationSettings } from './use-navigation-settings';

type Category = 'general' | 'device' | 'memory' | 'editor' | 'shortcuts';

const CATEGORIES: Array<{ value: Category; label: string }> = [
  { value: 'general', label: 'General' },
  { value: 'device', label: 'Device' },
  { value: 'memory', label: 'Memory' },
  { value: 'editor', label: 'Editor' },
  { value: 'shortcuts', label: 'Shortcuts' },
];

// Preferences: one category at a time (a list at the side, tabs in a narrow pane). Every
// setting is saved as soon as it changes.
export function Preferences({
  project,
  run,
}: {
  project: Project | undefined;
  run: (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;
}): React.JSX.Element {
  const [category, setCategory] = useState<Category>('general');
  // Lives here so a change still waiting to be saved survives a switch of category.
  const navigation = useNavigationSettings();
  const panelId = 'preferences-panel';
  return (
    <section className="preferences-view" aria-label="Preferences">
      <h1 className="preferences-view__title">Preferences</h1>
      <div className="preferences-view__body">
        <nav className="preferences-nav" aria-label="Preferences categories">
          {CATEGORIES.map((item) => (
            <Button
              key={item.value}
              variant="navigation"
              aria-current={item.value === category ? 'page' : undefined}
              onClick={() => setCategory(item.value)}
            >
              {item.label}
            </Button>
          ))}
        </nav>
        <div className="preferences-content">
          <div className="preferences-tabs">
            <Tabs<Category>
              label="Preferences categories"
              panelId={panelId}
              value={category}
              options={CATEGORIES}
              onChange={setCategory}
            />
          </div>
          <div id={panelId} role="tabpanel" className="preferences-panel">
            {category === 'general' && <PreferencesGeneral project={project} run={run} />}
            {category === 'device' && <PreferencesDevice />}
            {category === 'memory' && <PreferencesMemory />}
            {category === 'editor' && <PreferencesEditor settings={navigation} project={project} />}
            {category === 'shortcuts' && <PreferencesShortcuts settings={navigation} />}
          </div>
        </div>
      </div>
    </section>
  );
}
