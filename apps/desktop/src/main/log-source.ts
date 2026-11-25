import { randomUUID, createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AgentSnapshot,
  LogSourceRequest,
  LogSourceResult,
  Project,
  EditorPreferences,
} from '@bkb/protocol';
import { CALLSITE_TAG } from '../../../../packages/protocol/src/callsite';
import { callsiteFrames, isLibraryPath, stackFrames } from './stack-frames';
import { symbolicateFrame } from './metro-symbolicate';
import { resolveProjectSource, runConfiguredEditor } from './source-editor';
import type { EditorCommandRunner, SourceLocation } from './source-editor';
import { readBounded } from '../../../../packages/agent/src/assets/files';
import { assetSourceRoot } from '../../../../packages/agent/src/assets/authorization';
interface OwnedSource {
  request: LogSourceRequest;
  project: Project;
  source: SourceLocation;
  root: string;
  hash: string;
  expires: number;
}
export class LogSourceService {
  private readonly sources = new Map<string, OwnedSource>();
  private busy = 0;
  private readonly opening = new Set<string>();
  constructor(
    private readonly snapshot: () => Promise<AgentSnapshot>,
    private readonly editor: (workspaceId: string) => Promise<EditorPreferences>,
    private readonly run?: EditorCommandRunner,
  ) {}
  async inspect(request: LogSourceRequest): Promise<LogSourceResult> {
    if (this.busy >= 2) throw new Error('Two source resolutions are already pending.');
    this.busy++;
    try {
      return await this.resolve(request);
    } finally {
      this.busy--;
    }
  }
  private async resolve(request: LogSourceRequest): Promise<LogSourceResult> {
    const snapshot = await this.snapshot();
    const { project: registered, event } = this.current(snapshot, request);
    const project = { ...registered, metroEndpoints: [...registered.metroEndpoints] };
    const frames: LogSourceResult['frames'] = [];
    const unavailable: string[] = [];
    const deadline = Date.now() + 8000;
    // An error's own stack wins. Otherwise the call site the SDK recorded is used, and only
    // the first frame in the app's code counts (frames in libraries are skipped).
    const fromPayload = stackFrames(event.payload);
    const callsite = !fromPayload.length;
    for (const hint of callsite ? callsiteFrames(event.tags) : fromPayload) {
      if (Date.now() >= deadline) {
        unavailable.push('Source resolution deadline reached. Resolve fewer frames or retry.');
        break;
      }
      this.sameProject(project, await this.snapshot(), request);
      try {
        const basis = /^https?:/.test(hint.file) ? 'live-metro' : 'local';
        const mapped =
          basis === 'live-metro' ? await symbolicateFrame(project, hint, snapshot.projects) : hint;
        const path = await realpath(
          resolve(
            project.root,
            mapped.file.startsWith('file:') ? fileURLToPath(mapped.file) : mapped.file,
          ),
        );
        if (
          snapshot.projects.some(
            (other) =>
              other.workspaceId !== project.workspaceId &&
              inside(other.root, path) &&
              !inside(other.root, project.root),
          )
        )
          throw new Error('Source belongs to another registered workspace.');
        if (callsite && isLibraryPath(path)) continue;
        const root = await assetSourceRoot(await realpath(project.root), path);
        const source = await resolveProjectSource(root, { ...mapped, file: path });
        this.sameProject(project, await this.snapshot(), request, path);
        const id = randomUUID();
        this.sources.set(id, {
          request,
          project,
          root,
          source,
          hash: await hashFile(path),
          expires: Date.now() + 120000,
        });
        frames.push({ id, ...source, basis });
        if (callsite) break;
      } catch (error) {
        unavailable.push(
          error instanceof Error ? error.message.slice(0, 512) : 'Source unavailable.',
        );
      }
    }
    this.sameProject(project, await this.snapshot(), request);
    this.trim();
    if (!frames.length && !unavailable.length)
      unavailable.push(
        callsite && event.tags[CALLSITE_TAG]
          ? 'This log was not made in your app code (the SDK, Metro or a library wrote it).'
          : 'No supported stack location is retained in this event.',
      );
    return { frames, unavailable };
  }
  async open(id: string): Promise<void> {
    if (this.opening.has(id) || this.opening.size >= 2)
      throw new Error('Editor launch already pending.');
    this.opening.add(id);
    try {
      await this.launch(id);
    } finally {
      this.opening.delete(id);
    }
  }
  private async launch(id: string): Promise<void> {
    const owned = this.sources.get(id);
    if (!owned || owned.expires <= Date.now())
      throw new Error('Resolve the current event source again.');
    this.sameProject(owned.project, await this.snapshot(), owned.request, owned.source.file);
    const source = await resolveProjectSource(owned.root, owned.source);
    const editor = await this.editor(owned.project.workspaceId);
    this.sameProject(owned.project, await this.snapshot(), owned.request, owned.source.file);
    if ((await hashFile(source.file)) !== owned.hash)
      throw new Error('Source changed. Resolve the event again.');
    await runConfiguredEditor(source, editor, this.run);
  }
  private current(snapshot: AgentSnapshot, request: LogSourceRequest) {
    const project = snapshot.projects.find((entry) => entry.workspaceId === request.workspaceId);
    const event = snapshot.events.find(
      (entry) =>
        entry.workspaceId === request.workspaceId &&
        entry.targetId === request.targetId &&
        entry.runtimeInstanceId === request.runtimeInstanceId &&
        entry.eventId === request.eventId,
    );
    const target = snapshot.targets.find((entry) => entry.id === request.targetId);
    if (
      !project ||
      !event ||
      target?.status !== 'connected' ||
      target.runtimeInstanceId !== request.runtimeInstanceId ||
      target.workspaceId !== request.workspaceId
    )
      throw new Error('Event/runtime is no longer available in this workspace.');
    return { project, event };
  }
  private sameProject(
    project: Project,
    snapshot: AgentSnapshot,
    request: LogSourceRequest,
    file?: string,
  ): void {
    const current = this.current(snapshot, request).project;
    if (
      file &&
      snapshot.projects.some(
        (other) =>
          other.workspaceId !== project.workspaceId &&
          inside(other.root, file) &&
          !inside(other.root, project.root),
      )
    )
      throw new Error('Source belongs to another registered workspace.');
    if (
      current.token !== project.token ||
      current.root !== project.root ||
      JSON.stringify(current.metroEndpoints) !== JSON.stringify(project.metroEndpoints)
    )
      throw new Error('Workspace registration changed during source resolution.');
  }
  private trim(): void {
    for (const [id, entry] of this.sources)
      if (entry.expires <= Date.now()) this.sources.delete(id);
    while (this.sources.size > 32) {
      const id = this.sources.keys().next().value;
      if (id) this.sources.delete(id);
    }
  }
}
function inside(root: string, file: string): boolean {
  const path = relative(root, file);
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
}
async function hashFile(file: string): Promise<string> {
  return createHash('sha256')
    .update(await readBounded(file, 4 * 1024 * 1024))
    .digest('hex');
}
