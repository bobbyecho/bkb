import type { Project } from '@bkb/protocol';
import { PreferencesEditor } from './PreferencesEditor';
import { PreferencesShortcuts } from './PreferencesShortcuts';
import { PreferencesDevice, PreferencesGeneral, PreferencesMemory } from './PreferencesBasics';
import { useNavigationSettings } from './use-navigation-settings';

// Preferences: every setting of the app on one page. Every setting is saved as soon as it
// changes. What belongs to one project is under Project, not here.
export function Preferences({ project }: { project: Project | undefined }): React.JSX.Element {
  // Lives here so a change still waiting to be saved survives a scroll or a remount of a card.
  const navigation = useNavigationSettings();
  return (
    <section className="preferences-view" aria-label="Preferences">
      <h1 className="preferences-view__title">Preferences</h1>
      <div className="preferences-content">
        <div className="preferences-panel">
          <PreferencesGeneral />
          <PreferencesDevice />
          <PreferencesMemory />
          <PreferencesEditor settings={navigation} project={project} />
          <PreferencesShortcuts settings={navigation} />
        </div>
      </div>
    </section>
  );
}
