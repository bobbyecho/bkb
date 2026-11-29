import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { LogLevel, Project, Target } from '@bkb/protocol';
import type { SessionStore } from './store';

const ANSI_COLOR = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');

// Output of a project process BKB started (Metro, a build): one Metro-source Console
// event per non-empty line, attributed to the process's bundler target.
export function captureOutput(
  store: SessionStore,
  project: Project,
  target: Target,
  child: ChildProcess,
  // Sees each line without its color codes, for a caller that reacts to a known message.
  onLine?: (plain: string) => void,
): void {
  let pending = '';
  const read = (chunk: Buffer): void => {
    const lines = (pending + chunk.toString('utf8')).split(/\r?\n/);
    pending = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      addOutputEvent(store, project, target, line);
      onLine?.(line.replace(ANSI_COLOR, ''));
    }
  };
  child.stdout?.on('data', read);
  child.stderr?.on('data', read);
}

// A line BKB itself adds to a process's output, for example why a cache was cleared.
export function announce(
  store: SessionStore,
  project: Project,
  target: Target,
  line: string,
): void {
  addOutputEvent(store, project, target, line);
}

function addOutputEvent(store: SessionStore, project: Project, target: Target, line: string): void {
  const plain = line.replace(ANSI_COLOR, '');
  store.addEvent({
    eventId: randomUUID(),
    sequence: 0,
    timestamp: Date.now(),
    channel: target.appId,
    name: line.slice(0, 512),
    kind: 'log',
    level: outputLevel(plain),
    payload: null,
    tags: {},
    projectId: project.id,
    workspaceId: project.workspaceId,
    targetId: target.id,
    runtimeInstanceId: target.runtimeInstanceId,
    source: 'metro',
  });
}

// Metro prints the app's own console calls as " LOG  text"; those keep their `log` level.
export function outputLevel(plain: string): LogLevel {
  if (/\berror\b|failed/i.test(plain)) return 'error';
  if (/\bwarn/i.test(plain)) return 'warn';
  return /^\s?LOG\s{2,}\S/.test(plain) ? 'log' : 'info';
}

export function processTarget(project: Project, name: string, metroEndpoint: string): Target {
  return {
    id: 'process:' + randomUUID(),
    kind: 'bundler',
    projectId: project.id,
    workspaceId: project.workspaceId,
    runtimeInstanceId: randomUUID(),
    appId: name.toLowerCase(),
    name,
    source: 'metro',
    status: 'connected',
    metroEndpoint,
    capabilities: {
      console: { status: 'available', reason: `Output of the ${name} process BKB started.` },
    },
  };
}

// Metro and Gradle/Xcode spawn workers; stop the whole process group.
export function killGroup(pid: number): void {
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    return;
  }
  setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      // Already exited.
    }
  }, 4000).unref();
}
