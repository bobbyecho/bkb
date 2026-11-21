import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import type { MetroProcessState, Project, Target } from '@bkb/protocol';
import { captureOutput, killGroup, processTarget } from './process-output';
import type { SessionStore } from './store';
import { resolveNode } from './node-runtime';

interface Running {
  child: ChildProcess;
  target: Target;
  state: MetroProcessState;
}

export async function metroListening(port: number): Promise<boolean> {
  return metroEndpointListening(`http://127.0.0.1:${port}`);
}

export async function metroEndpointListening(endpoint: string): Promise<boolean> {
  try {
    const response = await fetch(new URL('/status', endpoint), {
      signal: AbortSignal.timeout(1000),
    });
    return (await response.text()).includes('packager-status:running');
  } catch {
    return false;
  }
}

// The project's own bundler entry: Expo CLI for Expo projects, else the RN CLI.
export function metroCommand(project: Project, port: number): string[] {
  const expo = join(project.root, 'node_modules/expo/bin/cli');
  if (project.framework === 'expo' && existsSync(expo))
    return [expo, 'start', '--dev-client', '--localhost', '--port', String(port)];
  const cli = join(project.root, 'node_modules/react-native/cli.js');
  if (existsSync(cli)) return [cli, 'start', '--port', String(port)];
  throw new Error('React Native CLI not found in node_modules. Install the project dependencies.');
}

// Metro processes BKB starts on explicit request. Output becomes Metro-source Console
// events; a Metro already listening on the port is attached instead of replaced.
export class MetroProcessService {
  private readonly running = new Map<string, Running>();

  constructor(
    private readonly store: SessionStore,
    private readonly ready: (project: Project, port: number) => Promise<void>,
  ) {}

  async start(project: Project, port: number): Promise<void> {
    if (this.running.has(project.workspaceId)) return;
    if (await metroListening(port)) {
      this.publish(project.workspaceId, {
        workspaceId: project.workspaceId,
        port,
        status: 'external',
      });
      await this.ready(project, port);
      return;
    }
    const node = await resolveNode(project.root);
    const child = spawn(node.path, metroCommand(project, port), {
      cwd: project.root,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PATH: dirname(node.path) + delimiter + (process.env.PATH ?? ''),
        CI: 'false',
        BROWSER: 'none',
        EXPO_NO_TELEMETRY: '1',
      },
    });
    const target = processTarget(project, 'Metro', `http://127.0.0.1:${port}`);
    const state: MetroProcessState = {
      workspaceId: project.workspaceId,
      port,
      status: 'starting',
      ...(node.version ? { node: node.version } : {}),
    };
    this.running.set(project.workspaceId, { child, target, state });
    this.store.targets.set(target.id, target);
    this.publish(project.workspaceId, state);
    captureOutput(this.store, project, target, child);
    child.once('exit', (code) => this.exited(project.workspaceId, code));
    void this.waitUntilReady(project, port);
  }

  stop(workspaceId: string): void {
    const entry = this.running.get(workspaceId);
    if (entry?.child.pid) killGroup(entry.child.pid);
    this.store.metroProcesses.delete(workspaceId);
  }

  close(): void {
    for (const workspaceId of [...this.running.keys()]) this.stop(workspaceId);
  }

  private async waitUntilReady(project: Project, port: number): Promise<void> {
    for (let attempt = 0; attempt < 120; attempt++) {
      const entry = this.running.get(project.workspaceId);
      if (!entry || entry.state.status !== 'starting') return;
      if (await metroListening(port)) {
        this.publish(project.workspaceId, { ...entry.state, status: 'running' });
        await this.ready(project, port).catch(() => undefined);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  private exited(workspaceId: string, code: number | null): void {
    const entry = this.running.get(workspaceId);
    if (!entry) return;
    this.running.delete(workspaceId);
    this.store.targets.set(entry.target.id, { ...entry.target, status: 'disconnected' });
    if (this.store.metroProcesses.has(workspaceId))
      this.publish(workspaceId, {
        ...entry.state,
        status: code ? 'error' : 'stopped',
        ...(code ? { message: `Metro exited with code ${code}. See Console for its output.` } : {}),
      });
  }

  private publish(workspaceId: string, state: MetroProcessState): void {
    const entry = this.running.get(workspaceId);
    if (entry) entry.state = state;
    this.store.metroProcesses.set(workspaceId, state);
  }
}
