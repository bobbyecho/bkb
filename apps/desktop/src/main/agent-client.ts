import type { InspectorAction, InspectorGeometry, InspectorSelection } from '@bkb/protocol';
import { utilityProcess } from 'electron';
import type { UtilityProcess } from 'electron';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { agentReplySchema, snapshotSchema } from '@bkb/protocol';
import type {
  AgentCommand,
  AgentSnapshot,
  NetworkBodyReply,
  NetworkBodyRequest,
  PluginAction,
  PluginResult,
  SqliteFileAction,
  SqliteResult,
} from '@bkb/protocol';
import type { ExplorerAction, ExplorerResult } from '@bkb/protocol/asset-explorer';
import type { StorageAction, StorageResult } from '@bkb/protocol/storage-workbench';
import { requestTimeout } from './request-timeout';

type AgentResponse = {
  // Absent only from a network body reply.
  snapshot?: AgentSnapshot;
  networkBody?: NetworkBodyReply;
  configText?: string;
  assetExplorer?: ExplorerResult;
  storage?: StorageResult;
  plugin?: PluginResult;
  sqliteFiles?: SqliteResult;
  inspector?: InspectorGeometry | InspectorSelection;
};

function isReady(message: unknown): boolean {
  return (
    typeof message === 'object' && message !== null && 'type' in message && message.type === 'ready'
  );
}

type PendingRequest = {
  resolve: (response: AgentResponse) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

// Output the agent printed last, kept so the stopped screen can say why it stopped.
const LOG_CHARACTERS = 8000;

export interface AgentFailure {
  exitCode: number | null;
  log: string;
}

export class AgentClient {
  private process!: UtilityProcess;
  private stopped = false;
  private failure: AgentFailure | undefined;
  private readonly pending = new Map<string, PendingRequest>();
  ready!: Promise<void>;
  onEvents: () => void = () => undefined;

  constructor(private readonly directory: string) {
    this.start();
  }

  // Starts a new agent after the last one stopped. The same client stays in every IPC handler.
  async restart(): Promise<void> {
    if (!this.stopped) return;
    this.start();
    await this.ready;
  }

  // Why the agent stopped, or undefined while it runs.
  stoppedBecause(): AgentFailure | undefined {
    return this.stopped ? this.failure : undefined;
  }

  private start(): void {
    this.stopped = false;
    this.failure = undefined;
    let log = '';
    const keep = (chunk: Buffer): void => {
      log = (log + chunk.toString('utf8')).slice(-LOG_CHARACTERS);
    };
    const child = utilityProcess.fork(join(__dirname, 'agent.cjs'), [this.directory], {
      serviceName: 'BKB Agent',
      stdio: 'pipe',
    });
    // Both pipes are read, so a chatty agent never blocks on a full pipe.
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);
    this.process = child;
    this.ready = new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('Agent startup timed out.')), 10000);
      child.on('message', (message: unknown) => {
        if (isReady(message)) {
          clearTimeout(deadline);
          resolve();
        } else this.receive(message);
      });
      child.once('exit', (exitCode) => {
        this.stopped = true;
        this.failure = { exitCode, log };
        clearTimeout(deadline);
        reject(new Error('Agent stopped.'));
        this.rejectPending();
      });
    });
    // A failed start is reported through `ready` to whoever awaits it, never as unhandled.
    this.ready.catch(() => undefined);
  }

  private rejectPending(): void {
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error('Agent stopped.'));
    }
    this.pending.clear();
  }

  async request(command: AgentCommand): Promise<AgentSnapshot> {
    const { snapshot } = await this.exchange(command);
    if (!snapshot) throw new Error('Agent returned no snapshot.');
    return snapshot;
  }

  async requestConfigText(projectId: string): Promise<string> {
    const response = await this.exchange({ type: 'config-text', projectId });
    return response.configText ?? '';
  }

  async requestNetworkBody(request: NetworkBodyRequest): Promise<NetworkBodyReply> {
    const response = await this.exchange({ type: 'network-body', request });
    if (!response.networkBody) throw new Error('Agent returned no network body.');
    return response.networkBody;
  }

  async requestAssetExplorer(action: ExplorerAction): Promise<ExplorerResult> {
    const response = await this.exchange({ type: 'asset-explorer', action });
    if (!response.assetExplorer) throw new Error('Agent returned no asset inventory result.');
    return response.assetExplorer;
  }
  async requestStorage(action: StorageAction): Promise<StorageResult> {
    const response = await this.exchange({ type: 'storage', action });
    if (!response.storage) throw new Error('Agent returned no storage result.');
    return response.storage;
  }

  async requestPlugin(action: PluginAction): Promise<PluginResult> {
    const response = await this.exchange({ type: 'plugin', action });
    if (!response.plugin) throw new Error('Agent returned no plugin result.');
    return response.plugin;
  }

  // Watch, unwatch and clear answer with nothing; reads answer with their result.
  async requestSqliteFiles(action: SqliteFileAction): Promise<SqliteResult | null> {
    const response = await this.exchange({ type: 'sqlite-files', action });
    return response.sqliteFiles ?? null;
  }

  async inspect(action: InspectorAction): Promise<InspectorGeometry | InspectorSelection> {
    const response = await this.exchange({ type: 'inspector', action });
    if (!response.inspector) throw new Error('Agent returned no inspector result.');
    return response.inspector;
  }

  private async exchange(command: AgentCommand): Promise<AgentResponse> {
    if (this.stopped) throw new Error('Agent stopped.');
    await this.ready;
    if (this.stopped) throw new Error('Agent stopped.');
    if (this.pending.size >= 64) throw new Error('Too many agent requests are pending.');
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Agent request timed out.'));
      }, requestTimeout(command));
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.process.postMessage({ id, command });
      } catch {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(new Error('Could not send the agent request.'));
      }
    });
  }

  async close(): Promise<void> {
    if (this.stopped) return;
    try {
      await this.request({ type: 'shutdown' });
    } catch {
      if (!this.stopped) this.process.kill();
    }
  }

  private receive(message: unknown): void {
    if (typeof message === 'object' && message !== null && 'type' in message) {
      if (message.type === 'events') this.onEvents();
      return;
    }
    const reply = agentReplySchema.safeParse(message);
    if (!reply.success) return;
    const request = this.pending.get(reply.data.id);
    if (!request) return;
    clearTimeout(request.timer);
    this.pending.delete(reply.data.id);
    if (!reply.data.ok) {
      request.reject(new Error(reply.data.error));
      return;
    }
    if (reply.data.networkBody) {
      request.resolve({ networkBody: reply.data.networkBody });
      return;
    }
    if (reply.data.configText !== undefined) {
      request.resolve({ configText: reply.data.configText });
      return;
    }
    const snapshot = snapshotSchema.safeParse(reply.data.snapshot);
    if (snapshot.success)
      request.resolve({
        snapshot: snapshot.data,
        ...(reply.data.assetExplorer ? { assetExplorer: reply.data.assetExplorer } : {}),
        ...(reply.data.storage ? { storage: reply.data.storage } : {}),
        ...(reply.data.plugin ? { plugin: reply.data.plugin } : {}),
        ...(reply.data.sqliteFiles ? { sqliteFiles: reply.data.sqliteFiles } : {}),
        ...(reply.data.inspector ? { inspector: reply.data.inspector } : {}),
      });
    else request.reject(new Error('Agent returned an invalid snapshot.'));
  }
}
