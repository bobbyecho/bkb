import { randomBytes, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { isIPv4 } from 'node:net';
import { buildBkbConfig } from '@bkb/protocol';
import type { LanPairingAction, LanPairingSession, LanInterface, Project } from '@bkb/protocol';
import type { SessionStore } from './store';
import { openSdkServer } from './sdk-server';
import type { SdkServerHandle } from './sdk-server';
import { sameToken } from './sdk-authorization';
const SESSION_MS = 15 * 60 * 1000;
interface RunningSession {
  state: LanPairingSession;
  project: Project;
  server: SdkServerHandle;
  timer?: ReturnType<typeof setTimeout>;
}
export function privateAddress(address: string): boolean {
  const parts = address.split('.').map(Number);
  return (
    isIPv4(address) &&
    parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) &&
    (parts[0] === 10 ||
      (parts[0] === 172 && (parts[1] ?? 0) >= 16 && (parts[1] ?? 0) <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 169 && parts[1] === 254))
  );
}
export function lanInterfaces(): LanInterface[] {
  return Object.entries(networkInterfaces()).flatMap(([name, interfaces]) =>
    (interfaces ?? [])
      .filter(
        (entry) => !entry.internal && entry.family === 'IPv4' && privateAddress(entry.address),
      )
      .map((entry) => ({ name, address: entry.address })),
  );
}
export class LanPairing {
  private readonly pending = new Set<string>();
  private closed = false;
  private readonly sessions = new Map<string, RunningSession>();
  constructor(
    private readonly store: SessionStore,
    private readonly interfaces = lanInterfaces,
    private readonly lifetime = SESSION_MS,
  ) {
    this.publish();
  }
  async action(action: LanPairingAction): Promise<void> {
    if (action.operation === 'stop') {
      await this.closeWorkspace(action.workspaceId);
      return;
    }
    if (this.closed || this.pending.has(action.workspaceId) || this.pending.size >= 4)
      throw new Error('LAN setup is unavailable or already pending.');
    this.pending.add(action.workspaceId);
    try {
      await this.start(action);
    } finally {
      this.pending.delete(action.workspaceId);
    }
  }
  private async start(action: Extract<LanPairingAction, { operation: 'start' }>): Promise<void> {
    const project = this.store.projects.get(action.workspaceId);
    if (!project) throw new Error('Select a registered workspace.');
    if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_-]*)+$/.test(action.appId))
      throw new Error('Enter the actual native package or bundle ID.');
    if (!this.interfaces().some((item) => item.address === action.address))
      throw new Error('Choose a current private IPv4 network interface.');
    if (this.sessions.size >= 4 && !this.sessions.has(action.workspaceId))
      throw new Error('Four LAN sessions are already active. Stop one first.');
    const token = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + this.lifetime;
    let active = true;
    const valid = (): boolean =>
      !this.closed &&
      active &&
      Date.now() < expiresAt &&
      this.store.projects.get(project.workspaceId) === project;
    const server = await openSdkServer(this.store, action.address, (hello) => {
      return valid() &&
        hello.projectId === project.id &&
        hello.app.id === action.appId &&
        sameToken(token, hello.token)
        ? { project, valid }
        : undefined;
    });
    if (!valid()) {
      await server.close('LAN setup is no longer current.');
      throw new Error('Workspace changed during LAN setup.');
    }
    await this.closeWorkspace(action.workspaceId);
    const state: LanPairingSession = {
      id: randomUUID(),
      workspaceId: project.workspaceId,
      appId: action.appId,
      address: action.address,
      endpoint: server.endpoint,
      expiresAt,
      setup: {
        ...buildBkbConfig({
          projectId: project.id,
          name: project.name,
          // The device runs one platform; the same ID serves both.
          android: { id: action.appId },
          ios: { id: action.appId },
          endpoint: server.endpoint,
        }),
        token,
      },
    };
    const session: RunningSession = { state, project, server };
    session.timer = setTimeout(() => {
      active = false;
      void this.closeWorkspace(project.workspaceId).catch(() =>
        this.store.notice('LAN session cleanup failed.'),
      );
    }, this.lifetime);
    // Revocation invalidates frame/command authorization before the close handshake completes.
    session.server = {
      endpoint: server.endpoint,
      close: async (reason) => {
        active = false;
        await server.close(reason);
      },
    };
    this.sessions.set(project.workspaceId, session);
    this.publish();
  }
  async closeWorkspace(workspaceId: string): Promise<void> {
    const session = this.sessions.get(workspaceId);
    if (!session) return;
    this.sessions.delete(workspaceId);
    clearTimeout(session.timer);
    this.publish();
    await session.server.close('LAN pairing stopped or expired. Create a new pairing session.');
  }
  async close(): Promise<void> {
    this.closed = true;
    await Promise.all([...this.sessions.keys()].map((id) => this.closeWorkspace(id)));
  }
  refreshInterfaces(): void {
    const interfaces = this.interfaces();
    this.store.lanInterfaces = interfaces;
    for (const session of this.sessions.values())
      if (
        !interfaces.some((item) => item.address === session.state.address) ||
        this.store.projects.get(session.project.workspaceId) !== session.project
      )
        void this.closeWorkspace(session.project.workspaceId).catch(() =>
          this.store.notice('LAN session cleanup failed.'),
        );
  }
  private publish(): void {
    this.store.lanPairings = [...this.sessions.values()].map((session) => session.state);
    this.store.lanInterfaces = this.interfaces();
  }
}
