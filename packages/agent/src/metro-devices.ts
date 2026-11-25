import { networkInterfaces } from 'node:os';
import type { Device, Target } from '@bkb/protocol';

// Hosts that reach this Mac's own Metro: loopback (also what `adb reverse` reports) and the
// Android emulator and Genymotion aliases for the host machine.
const HOST_ALIASES = ['localhost', '127.0.0.1', '::1', '10.0.2.2', '10.0.3.2'];

export type IsLocalHost = (host: string) => boolean;

// True for the loopback and emulator aliases and for any address of this machine, so a phone on
// the same Wi-Fi that loaded its bundle from the Mac's LAN address still counts.
export function localHostCheck(): IsLocalHost {
  let own: Set<string> | undefined;
  // The interface list is read once, and only when an address that is not an alias shows up.
  const ownAddresses = (): Set<string> =>
    (own ??= new Set(
      Object.values(networkInterfaces()).flatMap((entries) =>
        (entries ?? []).map((entry) => entry.address),
      ),
    ));
  return (host) => HOST_ALIASES.includes(host) || ownAddresses().has(host);
}

// Splits scheme://host:port (the SDK's bundle origin) into a host and a port.
function parseOrigin(origin: string): { host: string; port: number } | undefined {
  const match = /^(https?):\/\/(\[[^\]]+\]|[^:/]+)(?::(\d+))?$/.exec(origin);
  if (!match) return undefined;
  const host = (match[2] ?? '').replace(/^\[|\]$/g, '');
  return { host, port: match[3] ? Number(match[3]) : match[1] === 'https' ? 443 : 80 };
}

function osLabel(device: Device): string {
  const platform = device.platform === 'ios' ? 'iOS' : 'Android';
  return device.osVersion ? `${platform} ${device.osVersion}` : platform;
}

function deviceLabel(target: Target, devices: Device[]): string {
  const id = target.binding?.deviceId ?? target.deviceId;
  const device = devices.find((entry) => entry.id === id);
  return device ? `${device.name} · ${osLabel(device)}` : `${target.name} (device not identified)`;
}

// The devices whose app loaded its bundle from the Metro on `port`, by the origin the SDK
// reported in its hello. An app that reported none, or an origin that is not this Mac, is
// listed under no Metro rather than guessed.
export function devicesOnMetro(
  port: number,
  targets: Target[],
  devices: Device[],
  isLocalHost: IsLocalHost,
): string[] {
  const labels = new Set<string>();
  for (const target of targets) {
    if (target.source !== 'sdk' || target.kind === 'bundler' || target.status !== 'connected')
      continue;
    const origin = target.bundleOrigin ? parseOrigin(target.bundleOrigin) : undefined;
    if (origin?.port === port && isLocalHost(origin.host)) labels.add(deviceLabel(target, devices));
  }
  return [...labels].sort();
}
