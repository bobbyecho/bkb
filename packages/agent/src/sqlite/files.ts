import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sqliteFileActionSchema } from '@bkb/protocol';
import type {
  Device,
  NativeBinding,
  Project,
  SqliteFileAction,
  SqliteFilesState,
  SqliteResult,
  Target,
} from '@bkb/protocol';
import { runNative } from '../native/platform';
import type { RunNative } from '../native/types';
import { androidSandbox } from './android-sandbox';
import type { SandboxSource } from './copy';
import { SqliteFileSession } from './file-session';
import { readRows, readSchema } from './read';
import { simulatorSandbox } from './simulator-sandbox';

// The SQLite file fallback for every app whose SQLite tool is open (decision 0012). A watch is
// tied to one exact runtime; it ends, and its copies are deleted, on unwatch, on disconnect and
// when the agent stops.

export type SandboxFor = (
  binding: NativeBinding,
  device: Device | undefined,
) => Promise<SandboxSource>;

export function defaultSandbox(run: RunNative): SandboxFor {
  return async (binding, device) => {
    if (binding.platform === 'android') return androidSandbox(binding.deviceId, binding.appId, run);
    if (device?.kind === 'physical')
      throw new Error('Files on a physical iPhone cannot be read. Use the iOS Simulator.');
    return simulatorSandbox(binding.deviceId, binding.appId, run);
  };
}

export class SqliteFiles {
  private readonly sessions = new Map<string, { target: Target; session: SqliteFileSession }>();
  private root: string | undefined;

  constructor(
    private readonly targets: Map<string, Target>,
    private readonly projects: Map<string, Project>,
    private readonly devices: () => Device[],
    private readonly changed: () => void,
    private readonly sandboxFor: SandboxFor = defaultSandbox(runNative),
  ) {}

  async action(raw: unknown): Promise<SqliteResult | undefined> {
    const action = sqliteFileActionSchema.parse(raw);
    const target = this.currentTarget(action);
    if (action.operation === 'watch') return void this.watch(target);
    if (action.operation === 'unwatch') return void (await this.disconnect(target.id));
    if (action.operation === 'clear') {
      await this.disconnect(target.id);
      return void this.watch(target);
    }
    const session = this.sessions.get(target.id)?.session;
    if (!session) return { outcome: 'refused', reason: 'Open the SQLite tool first.' };
    if (action.operation === 'read-schema')
      return session.read(action.fileId, (db) => ({
        outcome: 'schema',
        tables: readSchema(db),
        truncated: false,
      }));
    return session.read(action.fileId, (db) =>
      readRows(db, action.table, action.offset, action.limit),
    );
  }

  snapshot(): SqliteFilesState[] {
    return [...this.sessions.values()].map(({ session }) => session.state());
  }

  async disconnect(targetId: string): Promise<void> {
    const entry = this.sessions.get(targetId);
    if (!entry) return;
    this.sessions.delete(targetId);
    await entry.session.stop();
    this.changed();
  }

  // Called when the agent stops: ends every watch and deletes the copies at once.
  close(): void {
    for (const { session } of this.sessions.values()) void session.stop();
    this.sessions.clear();
    if (this.root) rmSync(this.root, { recursive: true, force: true });
    this.root = undefined;
  }

  private watch(target: Target): void {
    if (this.sessions.get(target.id)?.target === target) return;
    void this.disconnect(target.id);
    const binding = target.binding;
    const device = this.devices().find((candidate) => candidate.id === binding?.deviceId);
    const sandbox = () =>
      binding
        ? this.sandboxFor(binding, device)
        : Promise.reject(new Error('BKB has not matched this app to its device yet.'));
    const directory = join(this.temporaryRoot(), randomUUID());
    const session = new SqliteFileSession(target.id, sandbox, directory, this.changed);
    this.sessions.set(target.id, { target, session });
    this.changed();
    void session.start();
  }

  private temporaryRoot(): string {
    this.root ??= mkdtempSync(join(tmpdir(), 'bkb-sqlite-'));
    return this.root;
  }

  private currentTarget(action: SqliteFileAction): Target {
    const { scope } = action;
    const target = this.targets.get(scope.targetId);
    const project = this.projects.get(scope.workspaceId);
    if (
      !target ||
      !project ||
      target.status !== 'connected' ||
      target.workspaceId !== scope.workspaceId ||
      target.projectId !== scope.projectId ||
      target.runtimeInstanceId !== scope.runtimeInstanceId
    )
      throw new Error('The request must name the current exact runtime.');
    return target;
  }
}
