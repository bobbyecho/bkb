import type { ReactNode } from 'react';
import type { Project } from '@bkb/protocol';
import { runEngineLabel } from './run-engine-label';
import { Button } from './ui/Button';
import { StatusBadge } from './ui/StatusBadge';
import { SettingRow, SettingsCard } from './ui/SettingRow';
import { useCopyText } from './use-copy-text';

// The project's technical identity at a glance. Its name is already in the header's project
// select, so the card starts with the facts.
export function ProjectFacts({
  project,
  readiness,
}: {
  project: Project;
  readiness: ReactNode;
}): React.JSX.Element {
  const copyText = useCopyText();
  const versions = [
    runEngineLabel(project),
    project.expoVersion ? `Expo ${project.expoVersion}` : '',
    `React Native ${project.reactNativeVersion}`,
  ].filter(Boolean);
  return (
    <SettingsCard>
      <SettingRow label="Framework">
        <div className="project-facts__chips">
          {versions.map((version) => (
            <StatusBadge key={version}>{version}</StatusBadge>
          ))}
        </div>
      </SettingRow>
      <SettingRow label="Folder" description={<code className="path">{project.root}</code>}>
        <Button size="compact" onClick={() => copyText(project.root, 'the path')}>
          Copy
        </Button>
      </SettingRow>
      <SettingRow label="Readiness">{readiness}</SettingRow>
    </SettingsCard>
  );
}
