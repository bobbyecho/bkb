import { z } from 'zod';
import { preflightStepsSchema, projectSettingsSchema } from '@bkb/protocol';
import type { AgentClient } from './agent-client';

// Project actions that touch the project folder or run its tools: pairing file, Metro and
// building, installing and launching the development app. Each input is validated before reaching the agent.
// Build variant, preflight steps and their manual run.
function registerProjectSettingsIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  agent: AgentClient,
): void {
  handle('bkb:project-settings', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), settings: projectSettingsSchema })
      .strict()
      .parse(input);
    return agent.request({ type: 'project-settings', ...fields });
  });
  for (const type of ['approve-preflight', 'reject-preflight'] as const)
    handle(`bkb:${type}`, (input) => {
      const fields = z
        .object({ projectId: z.string().min(1).max(256), steps: preflightStepsSchema })
        .strict()
        .parse(input);
      return agent.request({ type, ...fields });
    });
  handle('bkb:config-text', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256) })
      .strict()
      .parse(input);
    return agent.requestConfigText(fields.projectId);
  });
  handle('bkb:write-config', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), text: z.string().max(262144) })
      .strict()
      .parse(input);
    return agent.request({ type: 'write-config', ...fields });
  });
  handle('bkb:run-preflight', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256) })
      .strict()
      .parse(input);
    return agent.request({ type: 'run-preflight', ...fields });
  });
}

export function registerProjectIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  agent: AgentClient,
): void {
  registerProjectSettingsIpc(handle, agent);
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
      .object({
        projectId: z.string().min(1).max(256),
        deviceId: z.string().min(1).max(256),
        rebuild: z.boolean(),
      })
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
      .object({
        port: z.number().int().min(1).max(65535),
        force: z.boolean(),
        pid: z.number().int().positive().optional(),
      })
      .strict()
      .parse(input);
    return agent.request({ type: 'stop-metro', ...fields });
  });
  const project = z.object({ projectId: z.string().min(1).max(256) }).strict();
  handle('bkb:move-metro-port', (input) =>
    agent.request({ type: 'move-metro-port', ...project.parse(input) }),
  );
  handle('bkb:release-metro-port', (input) =>
    agent.request({ type: 'release-metro-port', ...project.parse(input) }),
  );
  handle('bkb:pairing-file', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), action: z.enum(['write', 'read']) })
      .strict()
      .parse(input);
    return agent.request({ type: 'pairing-file', ...fields });
  });
}
