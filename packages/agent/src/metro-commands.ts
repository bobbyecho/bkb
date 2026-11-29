import type { Project } from '@bkb/protocol';
import type { PairingFileState } from '@bkb/protocol/models';
import { releasePairingPort, writePairingFile } from './pairing-file';
import { scanMetroPorts } from './metro-scan';
import type { ScanDependencies } from './metro-scan';
import { STOP_GRACE_MS, defaultStopDependencies, stopMetroOnPort } from './metro-stop';
import type { StopDependencies } from './metro-stop';
import type { SessionStore } from './store';

// What the Metro page's commands need from the agent: the store, how a project's own Metro
// is stopped, and the pairing-file bookkeeping that already lives in the agent entry.
export interface MetroCommandContext {
  store: SessionStore;
  stopOwnMetro: (workspaceId: string) => void;
  rememberPairing: (workspaceId: string, state: PairingFileState) => void;
  takenPorts: (workspaceId: string) => Set<number>;
  // Drops the port BKB chose for the project from its data.
  forgetMetroPort: (workspaceId: string) => Promise<void>;
}

function knownPorts(store: SessionStore): number[] {
  const ports = new Set<number>();
  for (const state of store.pairingFiles.values()) if (state.metroPort) ports.add(state.metroPort);
  for (const process of store.metroProcesses.values()) ports.add(process.port);
  for (const project of store.projects.values())
    for (const endpoint of project.metroEndpoints) {
      const port = Number(new URL(endpoint).port);
      if (port > 0) ports.add(port);
    }
  return [...ports];
}

// Looks at the Metro port range and at every port a project saved or reserved. Run on demand:
// there is no background polling.
export async function scanMetro(
  context: MetroCommandContext,
  dependencies?: ScanDependencies,
): Promise<void> {
  const scan = await scanMetroPorts(knownPorts(context.store), dependencies);
  context.store.metroScan = scan;
  for (const port of [...context.store.metroStalled])
    if (!scan.running.has(port)) context.store.metroStalled.delete(port);
}

async function waitUntilPortFree(
  port: number,
  dependencies: Pick<StopDependencies, 'probe' | 'wait'>,
): Promise<boolean> {
  for (let waited = 0; waited < STOP_GRACE_MS + 1000; waited += 250) {
    if (!(await dependencies.probe(port)).running) return true;
    await dependencies.wait(250);
  }
  return false;
}

// Stops the Metro on a port: one BKB started through its own service, any other only after the
// safety checks in stopMetroOnPort. A Metro that ignores SIGTERM is marked so the page can
// offer Force stop.
export async function stopMetro(
  context: MetroCommandContext,
  port: number,
  force: boolean,
  dependencies?: StopDependencies,
  // The PID of a program that holds the port without being a Metro (see stopMetroOnPort).
  pid?: number,
): Promise<void> {
  const { store } = context;
  const own = [...store.metroProcesses.values()].find(
    (process) => process.port === port && process.status !== 'external',
  );
  const stopped = own
    ? await stopOwn(context, own.workspaceId, port, dependencies)
    : (await stopMetroOnPort(port, force, dependencies, pid)) !== 'still-running';
  for (const [workspaceId, process] of store.metroProcesses)
    if (process.port === port && process.status === 'external')
      store.metroProcesses.delete(workspaceId);
  if (stopped) {
    store.metroStalled.delete(port);
    return;
  }
  store.metroStalled.add(port);
  store.notice(`The Metro on port ${port} did not stop within 5 seconds. Use Force stop.`);
}

async function stopOwn(
  context: MetroCommandContext,
  workspaceId: string,
  port: number,
  dependencies?: StopDependencies,
): Promise<boolean> {
  context.stopOwnMetro(workspaceId);
  return waitUntilPortFree(port, dependencies ?? defaultStopDependencies());
}

// Gives a project another Metro port: the first free one that no other project reserves.
export async function moveMetroPort(context: MetroCommandContext, project: Project): Promise<void> {
  const { store } = context;
  const running = store.metroProcesses.get(project.workspaceId);
  if (running?.status === 'starting' || running?.status === 'running')
    throw new Error("Stop this project's Metro before moving its port.");
  const current = store.pairingFiles.get(project.workspaceId)?.metroPort;
  const state = await writePairingFile(
    project,
    context.takenPorts(project.workspaceId),
    new Set(current ? [current] : []),
  );
  context.rememberPairing(project.workspaceId, state);
  if (state.status === 'foreign')
    throw new Error('bkb.config.json belongs to another pairing; its Metro port was not changed.');
}

// Forgets a project's reserved Metro port: bkb.config.json loses `metro.port`, and the next
// Connect chooses a free port again. A Metro BKB runs for the project must be stopped first.
export async function releaseMetroPort(
  context: MetroCommandContext,
  project: Project,
): Promise<void> {
  const { store } = context;
  const running = store.metroProcesses.get(project.workspaceId);
  if (running?.status === 'starting' || running?.status === 'running')
    throw new Error("Stop this project's Metro before forgetting its port.");
  await context.forgetMetroPort(project.workspaceId);
  const state = await releasePairingPort(project);
  context.rememberPairing(project.workspaceId, state);
  if (state.status === 'foreign')
    throw new Error('bkb.config.json belongs to another pairing; its Metro port was kept.');
}
