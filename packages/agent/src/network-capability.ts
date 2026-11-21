import { NETWORK_CHANNEL, networkCoverageSchema } from '@bkb/protocol';
import type { LogEvent, Target } from '@bkb/protocol';
export function updateNetworkCapability(event: LogEvent, target: Target): void {
  if (event.source !== 'sdk' || event.channel !== NETWORK_CHANNEL || event.name !== 'coverage')
    return;
  const parsed = networkCoverageSchema.safeParse(event.payload);
  if (!parsed.success) return;
  const available = parsed.data.apis.filter((api) => api.status === 'available');
  target.capabilities ??= {};
  target.capabilities.network = {
    status: available.length ? 'limited' : 'unavailable',
    reason: available.length
      ? (
          'Runtime-reported ' +
          parsed.data.mode +
          ' capture: ' +
          available.map((api) => api.api).join(', ') +
          '. Other APIs may be unverified.'
        ).slice(0, 512)
      : 'The runtime reports no active Network collector.',
  };
}
