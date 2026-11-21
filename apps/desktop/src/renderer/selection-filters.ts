import type { Target } from '@bkb/protocol';

export function matchesSelectedMetro(
  target: Target | undefined,
  selectedEndpoint: string,
): boolean {
  if (selectedEndpoint === 'all') return true;
  if (selectedEndpoint === 'unbound') return !target?.metroEndpoint;
  return target?.metroEndpoint === selectedEndpoint;
}
