import { z } from 'zod';
import type { AgentClient } from './agent-client';

// Project actions that touch the project folder or run its tools: pairing file, Metro and
// building, installing and launching the development app. Each input is validated before reaching the agent.
export function registerProjectIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  agent: AgentClient,
): void {
  handle('bkb:launch-app', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), deviceId: z.string().min(1).max(256) })
      .strict()
      .parse(input);
    return agent.request({ type: 'launch-app', ...fields });
  });
  handle('bkb:reset-metro', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), deviceId: z.string().min(1).max(256) })
      .strict()
      .parse(input);
    return agent.request({ type: 'reset-metro', ...fields });
  });
  handle('bkb:build-app', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), deviceId: z.string().min(1).max(256) })
      .strict()
      .parse(input);
    return agent.request({ type: 'build-app', ...fields });
  });
  handle('bkb:metro-process', (input) => {
    const fields = z
      .object({
        projectId: z.string().min(1).max(256),
        action: z.enum(['start', 'stop', 'restart']),
      })
      .strict()
      .parse(input);
    return agent.request({ type: 'metro-process', ...fields });
  });
  handle('bkb:scan-metro', () => agent.request({ type: 'scan-metro' }));
  handle('bkb:stop-metro', (input) => {
    const fields = z
      .object({ port: z.number().int().min(1).max(65535), force: z.boolean() })
      .strict()
      .parse(input);
    return agent.request({ type: 'stop-metro', ...fields });
  });
  handle('bkb:move-metro-port', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256) })
      .strict()
      .parse(input);
    return agent.request({ type: 'move-metro-port', ...fields });
  });
  handle('bkb:pairing-file', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), action: z.enum(['write', 'ignore']) })
      .strict()
      .parse(input);
    return agent.request({ type: 'pairing-file', ...fields });
  });
}
