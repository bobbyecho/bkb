import { projectSettingsSchema } from '@bkb/protocol';
import type { PairingFileState, ProjectSettings } from '@bkb/protocol';

export interface BuildSettingsDraft {
  name: string;
  androidId: string;
  androidVariant: string;
  iosId: string;
  iosScheme: string;
  iosConfiguration: string;
  env: string;
  preflight: string;
  metroPort: string;
  endpoint: string;
}

// The form starts from what bkb.config.json holds. The Metro port counts only when the file
// names it: BKB's own choice is not the developer's to edit.
export function draftOf(
  projectName: string,
  file: PairingFileState | undefined,
): BuildSettingsDraft {
  return {
    name: file?.name ?? projectName,
    androidId: file?.android?.id ?? '',
    androidVariant: file?.android?.variant ?? 'debug',
    iosId: file?.ios?.id ?? '',
    iosScheme: file?.ios?.scheme ?? '',
    iosConfiguration: file?.ios?.configuration ?? 'Debug',
    env: Object.entries(file?.env ?? {})
      .map(([name, value]) => `${name}=${value}`)
      .join('\n'),
    preflight: (file?.preflight ?? []).join('\n'),
    metroPort: file?.metroPortSource === 'file' && file.metroPort ? String(file.metroPort) : '',
    endpoint: file?.connectionEndpoint ?? '',
  };
}

// Changes when the file's editable content changes, so the form starts again from the new file.
export function settingsKey(projectName: string, file: PairingFileState | undefined): string {
  return JSON.stringify(draftOf(projectName, file));
}

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseEnvironment(text: string): Record<string, string> | string {
  const env: Record<string, string> = {};
  for (const line of lines(text)) {
    const split = line.indexOf('=');
    if (split < 1) return `"${line.slice(0, 40)}" must look like NAME=value.`;
    env[line.slice(0, split).trim()] = line.slice(split + 1);
  }
  return env;
}

const text = (value: string): string | undefined => value.trim() || undefined;

export type ParsedSettings = { settings: ProjectSettings } | { error: string };

// Empty optional fields are left out; `projectSettingsSchema` checks the rest.
export function parseDraft(draft: BuildSettingsDraft): ParsedSettings {
  const env = parseEnvironment(draft.env);
  if (typeof env === 'string') return { error: env };
  const port = text(draft.metroPort);
  const parsed = projectSettingsSchema.safeParse({
    name: draft.name,
    android: { id: text(draft.androidId), variant: text(draft.androidVariant) },
    ios: {
      id: text(draft.iosId),
      scheme: text(draft.iosScheme),
      configuration: text(draft.iosConfiguration),
    },
    env,
    preflight: lines(draft.preflight),
    ...(port ? { metroPort: Number(port) } : {}),
    ...(text(draft.endpoint) ? { endpoint: text(draft.endpoint) } : {}),
  });
  if (!parsed.success)
    return {
      error:
        'Check the fields: a name, application IDs like com.example.app, variant and configuration names with letters and digits, a port from 1024 to 65535, an address like ws://host:8347, at most 8 preflight commands.',
    };
  return { settings: parsed.data };
}
