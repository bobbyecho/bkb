import type { AgentSnapshot, PluginCapability, Target } from '@bkb/protocol';

// How many events of a plugin the app threw away before sending them, for one runtime.
export function pluginDrops(
  snapshot: AgentSnapshot,
  target: Target | undefined,
  capability: PluginCapability,
): number {
  if (!target) return 0;
  const entry = snapshot.clientDrops?.find(
    (drops) => drops.targetId === target.id && drops.runtimeInstanceId === target.runtimeInstanceId,
  );
  return entry?.plugins?.[capability] ?? 0;
}

export function droppedMessage(count: number, what: string): string {
  const verb = count === 1 ? 'was' : 'were';
  return (
    count +
    ' ' +
    what +
    ' ' +
    verb +
    ' dropped in the app before they reached BKB, so this list has gaps. The app keeps at most 200 unsent events.'
  );
}
