import type { LogEvent } from './models';
export function eventIdentity(
  event: Pick<LogEvent, 'workspaceId' | 'targetId' | 'runtimeInstanceId' | 'eventId'>,
): string {
  return JSON.stringify([
    event.workspaceId,
    event.targetId,
    event.runtimeInstanceId,
    event.eventId,
  ]);
}
