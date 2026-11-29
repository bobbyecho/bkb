import type { AgentCommand } from '@bkb/protocol';

// Commands that wait for Metro (up to 60 seconds) before they answer get room for that wait, so
// the agent's own reason ("Metro did not become ready…") reaches the user instead of a timeout.
const SLOW_COMMANDS = new Set<AgentCommand['type']>([
  'launch-app',
  'build-app',
  'reset-metro',
  'metro-process',
  'run-preflight',
]);

export function requestTimeout(command: AgentCommand): number {
  return SLOW_COMMANDS.has(command.type) ? 120000 : 20000;
}
