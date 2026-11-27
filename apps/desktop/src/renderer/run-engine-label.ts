import type { Project } from '@bkb/protocol';

// The CLI BKB uses to build and start the project, as detected by the agent.
export function runEngineLabel(project: Pick<Project, 'framework'>): string {
  return project.framework === 'expo' ? 'Expo CLI' : 'React Native CLI';
}
