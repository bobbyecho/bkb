import { PLACEHOLDER_APP_ID, buildBkbConfig } from '@bkb/protocol';
import type { AgentSnapshot, Project } from '@bkb/protocol';
import { useCopyText } from './use-copy-text';

// Copies a bkb.config.json for this project. The application IDs are placeholders until
// they are set; the token stays in BKB, which hands it to the app when Metro builds it.
export function useCopySdkSetup(project: Project, snapshot: AgentSnapshot): () => void {
  const copyText = useCopyText();
  return (): void => {
    const setup = buildBkbConfig({
      projectId: project.id,
      name: project.name,
      android: { id: PLACEHOLDER_APP_ID },
      ios: { id: PLACEHOLDER_APP_ID },
      endpoint: snapshot.endpoint,
    });
    copyText(JSON.stringify(setup, null, 2), 'the SDK setup');
  };
}
