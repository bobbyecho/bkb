import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import type {
  AgentSnapshot,
  Project,
  InspectorSelection,
  InspectionPoint,
  InspectorNavigationState,
  EditorPreferences,
} from '@bkb/protocol';
import { assetSourceRoot } from '../../../../packages/agent/src/assets/authorization';
import { readBounded } from '../../../../packages/agent/src/assets/files';
import { resolveProjectSource, runConfiguredEditor } from './source-editor';
import type { SourceLocation, EditorCommandRunner } from './source-editor';
interface SourceHandle {
  id: string;
  point: InspectionPoint;
  source: SourceLocation;
  root: string;
  hash: string;
  metadata: string;
  workspaceId: string;
}
export class InspectorNavigation {
  private source: SourceHandle | undefined;
  constructor(
    private readonly editor: (workspaceId: string) => Promise<EditorPreferences>,
    private readonly run?: EditorCommandRunner,
  ) {}
  async remember(
    snapshot: AgentSnapshot,
    project: Project,
    point: InspectionPoint,
    selection: InspectorSelection,
  ): Promise<InspectorNavigationState> {
    this.clear();
    if (!selection.source)
      return {
        status: 'unavailable',
        reason: 'No source metadata is available for this component.',
      };
    try {
      const { file, root, source } = await this.locate(snapshot, project, selection);
      const id = randomUUID();
      this.source = {
        id,
        point: { ...point },
        source,
        root,
        workspaceId: project.workspaceId,
        hash: await sourceHash(file),
        metadata: selectionMetadata(selection),
      };
      return { status: 'available', id };
    } catch {
      return {
        status: 'unavailable',
        reason:
          'Source cannot be opened. Check its file, line and workspace ownership, then capture again.',
      };
    }
  }
  // Opens the selected component's source at once, without remembering it for a later call.
  async openSelection(
    snapshot: AgentSnapshot,
    project: Project,
    selection: InspectorSelection,
  ): Promise<void> {
    if (!selection.source) throw new Error('No source metadata is available for this component.');
    const { source } = await this.locate(snapshot, project, selection);
    await runConfiguredEditor(source, await this.editor(project.workspaceId), this.run);
  }

  private async locate(
    snapshot: AgentSnapshot,
    project: Project,
    selection: InspectorSelection,
  ): Promise<{ file: string; root: string; source: SourceLocation }> {
    if ((await realpath(project.root)) !== project.root) throw new Error('Workspace path changed.');
    const location = selection.source;
    if (!location) throw new Error('No source metadata is available for this component.');
    const hint = location.file.startsWith('file:') ? fileURLToPath(location.file) : location.file;
    const file = await realpath(resolve(project.root, hint));
    assertSourceOwner(snapshot, project, file);
    const root = await assetSourceRoot(await realpath(project.root), file);
    return { file, root, source: await resolveProjectSource(root, { ...location, file }) };
  }

  async open(
    id: string,
    reselect: (point: InspectionPoint) => Promise<InspectorSelection>,
    verify: (file: string) => Promise<void>,
  ): Promise<void> {
    const owned = this.source;
    if (!owned || owned.id !== id)
      throw new Error('Select the current component again before opening its source.');
    const selection = await reselect(owned.point);
    if (this.source !== owned || selectionMetadata(selection) !== owned.metadata)
      throw new Error('The selected component or source changed. Select again.');
    if ((await realpath(owned.root)) !== owned.root)
      throw new Error('Source root changed. Select again.');
    const source = await resolveProjectSource(owned.root, owned.source);
    if (source.file !== owned.source.file) throw new Error('Source path changed. Select again.');
    const editor = await this.editor(owned.workspaceId);
    if ((await sourceHash(source.file)) !== owned.hash)
      throw new Error('Source changed. Capture and select the component again.');
    await verify(source.file);
    if (this.source !== owned) throw new Error('Inspector source selection changed.');
    await runConfiguredEditor(source, editor, this.run);
  }
  clear(): void {
    this.source = undefined;
  }
}
function selectionMetadata(selection: InspectorSelection): string {
  return JSON.stringify([
    selection.source,
    selection.hierarchy.map((entry) => entry.name),
    selection.selectedIndex,
  ]);
}
export function assertSourceOwner(snapshot: AgentSnapshot, project: Project, file: string): void {
  for (const other of snapshot.projects) {
    if (other.workspaceId === project.workspaceId) continue;
    if (inside(other.root, file) && !inside(other.root, project.root))
      throw new Error('Source belongs to another registered workspace.');
  }
}
function inside(root: string, file: string): boolean {
  const path = relative(root, file);
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
}
async function sourceHash(file: string): Promise<string> {
  return createHash('sha256')
    .update(await readBounded(file, 4 * 1024 * 1024))
    .digest('hex');
}
