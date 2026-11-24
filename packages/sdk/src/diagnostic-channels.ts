import { InspectorChannel } from './inspector-channel';
import { PluginControlChannel } from './plugin-control-channel';
import { RendersChannel } from './renders-channel';
import type { LoggerConfig } from './types';
import type { TransportExtension } from './transport';
import type { RenderEvent } from '../../protocol/src/renders-provider';
// The `plugins` field of the hello message: which plugins report events, by provider id.
function pluginHello(config: LoggerConfig): { plugins?: Record<string, string> } {
  const providers = config.pluginProviders ?? [];
  if (!providers.length) return {};
  const plugins: Record<string, string> = {};
  for (const provider of providers) plugins[provider.capability] = provider.instanceId;
  return { plugins };
}

export function diagnosticChannels(
  config: LoggerConfig,
  runtimeInstanceId: string,
): {
  extension: TransportExtension;
  connect: (send: (message: unknown) => boolean, record: (event: RenderEvent) => void) => void;
  dispose: () => void;
} {
  const inspector = config.inspector?.enabled ? new InspectorChannel(config.inspector) : undefined;
  const renders = config.renders?.enabled
    ? new RendersChannel(config.renders, runtimeInstanceId)
    : undefined;
  const takesRequests = (config.pluginProviders ?? []).some((provider) => !!provider.handleCommand);
  const control = takesRequests
    ? new PluginControlChannel(config.pluginProviders ?? [], runtimeInstanceId)
    : undefined;
  return {
    extension: {
      hello: { ...inspector?.hello, ...renders?.hello, ...pluginHello(config) },
      receive: (message) => {
        inspector?.receive(message);
        renders?.receive(message);
        control?.receive(message);
      },
      disconnected: () => {
        inspector?.disconnected();
        renders?.disconnected();
        control?.disconnected();
      },
    },
    connect: (send, record) => {
      if (inspector) inspector.send = send;
      if (control) control.send = send;
      if (renders) {
        renders.send = send;
        renders.record = record;
      }
    },
    dispose: () => renders?.dispose(),
  };
}
