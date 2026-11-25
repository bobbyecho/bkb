import { listenerOnPort, probeMetro } from './metro-scan';
import type { ListenerInfo, MetroProbe } from './metro-scan';

export const STOP_GRACE_MS = 5000;
const POLL_MS = 250;

export interface StopDependencies {
  probe: (port: number) => Promise<MetroProbe>;
  listener: (port: number) => Promise<ListenerInfo | undefined>;
  kill: (pid: number, signal: 'SIGTERM' | 'SIGKILL') => void;
  wait: (milliseconds: number) => Promise<void>;
  graceMs: number;
}

export type StopOutcome = 'stopped' | 'already-stopped' | 'still-running';

export function defaultStopDependencies(): StopDependencies {
  return DEFAULTS;
}

const DEFAULTS: StopDependencies = {
  probe: probeMetro,
  listener: (port) => listenerOnPort(port),
  kill: (pid, signal) => process.kill(pid, signal),
  wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  graceMs: STOP_GRACE_MS,
};

function killFailure(error: unknown, listener: ListenerInfo): Error {
  const code = (error as { code?: unknown }).code;
  if (code === 'EPERM')
    return new Error(
      `BKB is not allowed to stop ${listener.name} (pid ${listener.pid}); it belongs to another user. Stop it from a terminal with: kill ${listener.pid}`,
    );
  if (code === 'ESRCH') return new Error(`The process ${listener.pid} had already exited.`);
  return new Error(`Could not stop ${listener.name} (pid ${listener.pid}).`, { cause: error });
}

// Stops a Metro BKB did not start. It signals a process only when that PID listens on the port
// according to lsof AND the port answers /status as a running packager, so a database or a
// web server on the same port is not touched by accident. The owner can still stop such a
// program on purpose: `expectedPid` is the PID the page showed, and only a listener with that
// PID is signalled. SIGTERM by default; `force` sends SIGKILL. Resolves 'still-running' when the
// port is still held after the grace period.
export async function stopMetroOnPort(
  port: number,
  force: boolean,
  dependencies: StopDependencies = DEFAULTS,
  expectedPid?: number,
): Promise<StopOutcome> {
  const probe = await dependencies.probe(port);
  const listener = await dependencies.listener(port);
  if (!probe.running) {
    if (!listener) return 'already-stopped';
    if (listener.pid !== expectedPid)
      throw new Error(
        `Port ${port} is used by ${listener.name} (pid ${listener.pid}), not by a Metro. BKB does not stop it.`,
      );
    return signalAndWait(
      listener,
      force,
      dependencies,
      async () => !!(await dependencies.listener(port)),
    );
  }
  if (!listener)
    throw new Error(
      `BKB could not find which process listens on port ${port}, so it cannot stop that Metro safely. Stop it from the terminal where it runs.`,
    );
  return signalAndWait(
    listener,
    force,
    dependencies,
    async () => (await dependencies.probe(port)).running,
  );
}

async function signalAndWait(
  listener: ListenerInfo,
  force: boolean,
  dependencies: StopDependencies,
  held: () => Promise<boolean>,
): Promise<StopOutcome> {
  try {
    dependencies.kill(listener.pid, force ? 'SIGKILL' : 'SIGTERM');
  } catch (error) {
    throw killFailure(error, listener);
  }
  const deadline = force ? 2000 : dependencies.graceMs;
  for (let waited = 0; waited < deadline; waited += POLL_MS) {
    await dependencies.wait(POLL_MS);
    if (!(await held())) return 'stopped';
  }
  return 'still-running';
}
