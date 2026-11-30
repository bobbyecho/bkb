import type { AgentSnapshot } from '@bkb/protocol';

type Run = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;

// Runs `add` (the folder dialog) and selects the project it adds. The selection waits for `run` to
// store the new snapshot: a selection that names a project the snapshot does not hold yet is
// treated as a removed project and cleared. A cancelled dialog, or a folder BKB already holds,
// adds nothing and leaves the selection alone.
export async function addProjectAndSelect(
  run: Run,
  known: AgentSnapshot,
  selectProject: (workspaceId: string) => void,
  add: () => Promise<AgentSnapshot | null>,
): Promise<void> {
  let addedId: string | undefined;
  await run(async () => {
    const next = await add();
    addedId = next?.projects.find(
      (project) => !known.projects.some((entry) => entry.workspaceId === project.workspaceId),
    )?.workspaceId;
    return next;
  });
  if (addedId) selectProject(addedId);
}
