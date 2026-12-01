import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import type { MetroProcessState, Project, Target } from '@bkb/protocol';
import { announce, captureOutput, killGroup, processTarget } from './process-output';
import { babelFingerprint } from './metro-cache';
import { watchEntryNotFound } from './metro-entry-hint';
import type { CacheMemory } from './metro-cache';
import type { SessionStore } from './store';
import { resolveNode } from './node-runtime';
import { userEnvironment } from './shell-env';
import { refreshWatchman } from './watchman';
import { ipv6OnlyMessage, metroReach, nodeVersionOf, withIpv4First } from './metro-loopback';

export { metroEndpointListening, metroListening } from './metro-loopback';

interface Running {
  child: ChildProcess;
  target: Target;
  state: MetroProcessState;
}

// The project directory a Metro serves, from the header it sends with /status.
async function metroProjectRoot(port: number): Promise<string | undefined> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/status`, {
      signal: AbortSignal.timeout(1000),
    });
    return response.headers.get('x-react-native-project-root') ?? undefined;
  } catch {
    return undefined;
  }
}

// True when a Metro answers on the port but serves a different project directory. Attaching
// to it would load another app's bundle ("Unable to resolve module ./index").
export async function foreignMetro(project: Project, port: number): Promise<string | undefined> {
  const root = await metroProjectRoot(port);
  if (!root) return undefined;
  const same = async (path: string): Promise<string> => realpath(path).catch(() => path);
  return (await same(root)) === (await same(project.root)) ? undefined : root;
}

// The project's own bundler entry: Expo CLI for Expo projects, else the RN CLI.
export function metroCommand(project: Project, port: number, resetCache = false): string[] {
  const expo = join(project.root, 'node_modules/expo/bin/cli');
  if (project.framework === 'expo' && existsSync(expo))
    return [
      expo,
      'start',
      '--dev-client',
      '--localhost',
      '--port',
      String(port),
      ...(resetCache ? ['--clear'] : []),
    ];
  const cli = join(project.root, 'node_modules/react-native/cli.js');
  if (existsSync(cli))
    return [cli, 'start', '--port', String(port), ...(resetCache ? ['--reset-cache'] : [])];
  throw new Error('React Native CLI not found in node_modules. Install the project dependencies.');
}

// Metro processes BKB starts on explicit request. Output becomes Metro-source Console
// events; a Metro already listening on the port is attached instead of replaced.
export class MetroProcessService {
  private readonly running = new Map<string, Running>();

  constructor(
    private readonly store: SessionStore,
    private readonly ready: (project: Project, port: number) => Promise<void>,
    private readonly memory: CacheMemory,
  ) {}

  // Restarts a Metro BKB started, with a cleared transform cache.
  async restart(
    project: Project,
    port: number,
    reason = 'Metro cache cleared on request.',
  ): Promise<void> {
    const entry = this.running.get(project.workspaceId);
    if (!entry && this.store.metroProcesses.get(project.workspaceId)?.status === 'external')
      throw new Error(
        'This Metro was not started by BKB, so it cannot be restarted here. Stop it and press Connect, or restart it yourself with --reset-cache (Expo: --clear).',
      );
    if (entry) await this.stopAndWait(project.workspaceId, entry);
    await this.start(project, port, reason);
  }

  private async stopAndWait(workspaceId: string, entry: Running): Promise<void> {
    const exited = new Promise<void>((resolve) => {
      entry.child.once('exit', () => resolve());
      setTimeout(resolve, 6000).unref();
    });
    this.stop(workspaceId);
    await exited;
  }

  // `forced` is the reason to clear the cache regardless of what changed.
  async start(project: Project, port: number, forced?: string): Promise<void> {
    if (this.running.has(project.workspaceId)) return;
    const reach = await metroReach(port);
    if (reach === 'ipv6-only') throw new Error(ipv6OnlyMessage(port));
    if (reach === 'ipv4') {
      const other = await foreignMetro(project, port);
      if (other) throw new Error(`Port ${port} is used by a Metro for ${other}, not this project.`);
      if (forced)
        this.store.notice(
          'A Metro BKB did not start is already running, so its cache was not cleared. Restart it with --reset-cache (Expo: --clear) if needed.',
        );
      this.publish(project.workspaceId, {
        workspaceId: project.workspaceId,
        port,
        status: 'external',
      });
      await this.ready(project, port);
      return;
    }
    const node = await resolveNode(project.root);
    const nodeVersion = node.version ?? (await nodeVersionOf(node.path));
    const user = await userEnvironment();
    if (user.problem) this.store.notice(user.problem);
    const nodeOptions = withIpv4First(user.env.NODE_OPTIONS, nodeVersion);
    const fingerprint = await babelFingerprint(
      project.root,
      `${project.token}\0${project.listenerEndpoint ?? ''}`,
    );
    const reason =
      forced ??
      ((await this.memory.changed(project.workspaceId, fingerprint))
        ? 'Metro cache cleared: the Babel configuration or bkb.config.json changed since the last start.'
        : undefined);
    // A cleared cache must not be fed by Watchman's old file list.
    if (reason) await refreshWatchman(project.root);
    const metroArguments = metroCommand(project, port, !!reason);
    const child = spawn(node.path, metroArguments, {
      cwd: project.root,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...user.env,
        PATH: dirname(node.path) + delimiter + (user.env.PATH ?? ''),
        CI: 'false',
        BROWSER: 'none',
        EXPO_NO_TELEMETRY: '1',
        ...project.build?.env,
        ...(nodeOptions ? { NODE_OPTIONS: nodeOptions } : {}),
      },
    });
    const target = processTarget(project, 'Metro', `http://127.0.0.1:${port}`);
    const state: MetroProcessState = {
      workspaceId: project.workspaceId,
      port,
      status: 'starting',
      ...(node.version ? { node: node.version } : {}),
      ...(child.pid ? { pid: child.pid } : {}),
      command: [node.path, ...metroArguments].join(' ').slice(0, 1024),
    };
    this.running.set(project.workspaceId, { child, target, state });
    this.store.targets.set(target.id, target);
    this.publish(project.workspaceId, state);
    captureOutput(
      this.store,
      project,
      target,
      child,
      watchEntryNotFound((line) => announce(this.store, project, target, line)),
    );
    if (reason) announce(this.store, project, target, reason);
    void this.memory.remember(project.workspaceId, fingerprint).catch(() => undefined);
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
      const reach = await metroReach(port);
      if (reach === 'ipv4') {
        this.publish(project.workspaceId, { ...entry.state, status: 'running' });
        await this.ready(project, port).catch(() => undefined);
        return;
      }
      // Possible only with a Node too old for --dns-result-order; say so instead of waiting.
      if (reach === 'ipv6-only') {
        this.publish(project.workspaceId, {
          ...entry.state,
          status: 'error',
          message: ipv6OnlyMessage(port),
        });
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
