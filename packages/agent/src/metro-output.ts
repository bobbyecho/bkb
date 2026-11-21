import { StringDecoder } from 'node:string_decoder';
import { open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import eventTypes from '../../protocol/src/metro-events.json';
import type { Project, Target, MetroOutput } from '@bkb/protocol';
import type { SessionStore } from './store';
import { assertMetroOwnership, metroEndpointKey, normalizeMetroEndpoint } from './metro-endpoint';
const headerSchema = z.strictObject({
  version: z.literal(1),
  sessionId: z.string().regex(/^[a-f0-9]{32}$/),
  root: z.string().max(4096),
  endpoint: z.string().max(2048),
});
const frameSchema = z.strictObject({
  version: z.literal(1),
  sessionId: z.string(),
  type: z.string().max(128),
  message: z.string().max(4096),
  timestamp: z.number().finite().nonnegative(),
});
interface Output {
  project: Project;
  target: Target;
  state: MetroOutput;
  file: string;
  sessionId: string;
  inode: number;
  device: number;
  offset: number;
  pending: string;
  decoder: StringDecoder;
  timer?: ReturnType<typeof setInterval> | undefined;
  busy: boolean;
}
async function readHeader(file: string) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 9 * 1024 * 1024)
      throw new Error('Reporter file exceeds its regular-file limit.');
    const bytes = Buffer.alloc(Math.min(8192, stat.size));
    await handle.read(bytes, 0, bytes.length, 0);
    const newline = bytes.indexOf(10);
    if (newline < 0) throw new Error('Reporter session header is missing.');
    return {
      header: headerSchema.parse(JSON.parse(bytes.subarray(0, newline).toString('utf8'))),
      stat,
    };
  } finally {
    await handle.close();
  }
}
export class MetroOutputService {
  private readonly outputs = new Map<string, Output>();
  constructor(private readonly store: SessionStore) {}
  private key(workspaceId: string, endpoint: string): string {
    return JSON.stringify([workspaceId, metroEndpointKey(endpoint)]);
  }
  async attach(workspaceId: string, input: string, selectedFile: string): Promise<void> {
    const project = this.store.projects.get(workspaceId);
    const endpoint = normalizeMetroEndpoint(input);
    assertMetroOwnership(this.store.projects.values(), workspaceId, endpoint);
    if (
      !project ||
      !project.metroEndpoints.some(
        (saved) => metroEndpointKey(saved) === metroEndpointKey(endpoint),
      )
    )
      throw new Error('Select a registered Metro for this workspace.');
    const file = await realpath(selectedFile);
    const { header, stat } = await readHeader(file);
    if (
      header.root !== (await realpath(project.root)) ||
      metroEndpointKey(header.endpoint) !== metroEndpointKey(endpoint)
    )
      throw new Error('Reporter belongs to another project or Metro endpoint.');
    const key = this.key(workspaceId, endpoint);
    if (this.outputs.size >= 8 && !this.outputs.has(key))
      throw new Error('Eight Metro output sources are attached. Detach another source first.');
    if (this.store.projects.get(workspaceId) !== project)
      throw new Error('Workspace changed while attaching output.');
    this.detach(workspaceId, endpoint);
    const target: Target = {
      id: 'metro-output:' + randomUUID(),
      kind: 'bundler',
      projectId: project.id,
      workspaceId,
      runtimeInstanceId: header.sessionId,
      appId: 'metro-output',
      name: 'Metro build output',
      source: 'metro',
      status: 'connected',
      metroEndpoint: endpoint,
      capabilities: {
        console: {
          status: 'limited',
          reason:
            'Explicit reporter build/status/error output. Client JS logs excluded; server PID is not attested.',
        },
      },
    };
    const output: Output = {
      project,
      target,
      state: {
        workspaceId,
        endpoint,
        status: 'active',
        reason: 'Capturing new reporter build/error events; existing lines are skipped.',
      },
      file,
      sessionId: header.sessionId,
      inode: stat.ino,
      device: stat.dev,
      offset: stat.size,
      pending: '',
      decoder: new StringDecoder('utf8'),
      busy: false,
    };
    this.outputs.set(key, output);
    this.store.targets.set(target.id, target);
    output.timer = setInterval(() => {
      void this.poll(output);
    }, 500);
    this.publish();
  }
  private async poll(output: Output): Promise<void> {
    if (output.busy) return;
    output.busy = true;
    try {
      if (!this.current(output)) {
        this.fail(output, 'Project or Metro registration changed. Attach output again.');
        return;
      }
      const { header, stat } = await readHeader(output.file);
      if (
        stat.ino !== output.inode ||
        stat.dev !== output.device ||
        header.sessionId !== output.sessionId ||
        stat.size < output.offset
      )
        throw new Error(
          'Reporter restarted or the file was replaced. Attach the current reporter session again.',
        );
      if (stat.size - output.offset > 65536)
        throw new Error(
          'Metro output exceeded its read budget. Attach again to capture new events.',
        );
      if (stat.size === output.offset) return;
      const handle = await open(output.file, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const bytes = Buffer.alloc(stat.size - output.offset);
        const read = await handle.read(bytes, 0, bytes.length, output.offset);
        const after = await handle.stat();
        if (
          read.bytesRead !== bytes.length ||
          after.ino !== output.inode ||
          after.dev !== output.device ||
          !this.current(output)
        )
          throw new Error('Reporter changed during read.');
        output.offset = stat.size;
        output.pending += output.decoder.write(bytes);
      } finally {
        await handle.close();
      }
      let newline;
      while ((newline = output.pending.indexOf('\n')) !== -1) {
        const line = output.pending.slice(0, newline);
        output.pending = output.pending.slice(newline + 1);
        this.line(output, line);
      }
      if (Buffer.byteLength(output.pending) > 8192)
        throw new Error('Reporter frame exceeded its line limit.');
    } catch (error) {
      this.fail(output, error instanceof Error ? error.message : 'Cannot read reporter output.');
    } finally {
      output.busy = false;
    }
  }
  private line(output: Output, line: string): void {
    if (!line || !this.current(output)) return;
    const event = frameSchema.parse(JSON.parse(line));
    if (event.sessionId !== output.sessionId)
      throw new Error('Reporter generation changed. Attach output again.');
    if (!eventTypes.includes(event.type)) return;
    if (event.type === 'bkb_limit_reached') {
      this.fail(output, event.message);
      return;
    }
    this.store.addEvent({
      eventId: randomUUID(),
      sequence: 0,
      timestamp: event.timestamp,
      channel: 'metro',
      name: event.type,
      kind: 'log',
      level: /error|failed/.test(event.type) ? 'error' : 'info',
      payload: event.message,
      tags: {},
      projectId: output.project.id,
      workspaceId: output.project.workspaceId,
      targetId: output.target.id,
      runtimeInstanceId: output.target.runtimeInstanceId,
      source: 'metro',
    });
  }
  private current(output: Output): boolean {
    return (
      this.outputs.get(this.key(output.project.workspaceId, output.state.endpoint)) === output &&
      output.state.status === 'active' &&
      this.store.projects.get(output.project.workspaceId) === output.project &&
      output.project.metroEndpoints.some(
        (endpoint) => metroEndpointKey(endpoint) === metroEndpointKey(output.state.endpoint),
      )
    );
  }
  private fail(output: Output, reason: string): void {
    clearInterval(output.timer);
    output.pending = '';
    output.target.status = 'disconnected';
    output.state.status = 'unavailable';
    output.state.reason = reason.slice(0, 512);
    this.publish();
  }
  detach(workspaceId: string, endpoint: string): void {
    const key = this.key(workspaceId, endpoint);
    const output = this.outputs.get(key);
    if (!output) return;
    clearInterval(output.timer);
    output.target.status = 'disconnected';
    if (this.store.targets.get(output.target.id) === output.target)
      this.store.targets.delete(output.target.id);
    this.outputs.delete(key);
    this.publish();
  }
  closeWorkspace(workspaceId: string): void {
    for (const output of this.outputs.values())
      if (output.project.workspaceId === workspaceId)
        this.detach(workspaceId, output.state.endpoint);
  }
  close(): void {
    for (const output of this.outputs.values())
      this.detach(output.project.workspaceId, output.state.endpoint);
  }
  private publish(): void {
    this.store.metroOutputs = [...this.outputs.values()].map((output) => ({ ...output.state }));
  }
}
