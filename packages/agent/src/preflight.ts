import { spawn } from 'node:child_process';
import type { Project } from '@bkb/protocol';
import { buildEnvironment } from './app-build';
import { resolveNode } from './node-runtime';
import { userEnvironment } from './shell-env';
import { announce, captureOutput, killGroup, processTarget } from './process-output';
import type { SessionStore } from './store';

// The project's own commands (generate env files, codegen) that must run before its app is built
// or its Metro starts. They run once per project session; changing the variant or the steps, or
// "Run preflight again", makes the next action run them again.
export class PreflightService {
  private readonly done = new Set<string>();
  private readonly running = new Map<string, number>();

  constructor(private readonly store: SessionStore) {}

  async ensure(
    project: Project,
    metroPort: number,
    ids: Record<string, string> = {},
  ): Promise<void> {
    if (!project.preflight?.length || this.done.has(project.workspaceId)) return;
    await this.run(project, metroPort, ids);
  }

  invalidate(workspaceId: string): void {
    this.done.delete(workspaceId);
  }

  // Stops at the first failing step and says which one; Console holds its output.
  async run(project: Project, metroPort: number, ids: Record<string, string> = {}): Promise<void> {
    const steps = project.preflight ?? [];
    if (this.running.has(project.workspaceId)) throw new Error('Preflight is already running.');
    this.done.delete(project.workspaceId);
    if (!steps.length) return;
    const node = await resolveNode(project.root);
    const user = await userEnvironment();
    if (user.problem) this.store.notice(user.problem);
    const env = {
      ...buildEnvironment(user.env, node.path, this.store.tools.adb),
      ...project.build?.env,
      ...ids,
      BKB_METRO_PORT: String(metroPort),
    };
    const target = processTarget(project, 'Preflight', `http://127.0.0.1:${metroPort}`);
    this.store.targets.set(target.id, target);
    this.running.set(project.workspaceId, 0);
    try {
      for (const [index, command] of steps.entries()) {
        announce(this.store, project, target, `Preflight ${index + 1}/${steps.length}: ${command}`);
        const code = await this.runStep(project, target, command, env);
        if (code !== 0)
          throw new Error(
            `Preflight step "${command.slice(0, 60)}" exited with code ${code ?? 'unknown'}. See Console for its output.`,
          );
      }
      this.done.add(project.workspaceId);
    } finally {
      this.running.delete(project.workspaceId);
      this.store.targets.set(target.id, { ...target, status: 'disconnected' });
    }
  }

  private runStep(
    project: Project,
    target: ReturnType<typeof processTarget>,
    command: string,
    env: NodeJS.ProcessEnv,
  ): Promise<number | null> {
    return new Promise((resolve, reject) => {
      const child = spawn('/bin/sh', ['-c', command], {
        cwd: project.root,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env,
      });
      this.running.set(project.workspaceId, child.pid ?? 0);
      captureOutput(this.store, project, target, child);
      child.once('error', reject);
      child.once('exit', resolve);
    });
  }

  close(): void {
    for (const pid of this.running.values()) if (pid) killGroup(pid);
    this.running.clear();
  }
}
