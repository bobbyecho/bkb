import {
  DEFAULT_ANDROID_VARIANT,
  DEFAULT_IOS_CONFIGURATION,
  PLACEHOLDER_APP_ID,
} from '@bkb/protocol/bkb-config';
import type { BuildSettings, PairingFileState, Project } from '@bkb/protocol';
import { detectAppIds, detectIosScheme } from './app-id';
import { INVALID_CONFIG, stateOfJson } from './pairing-file';
import type { PairingJson } from './pairing-file';

export const PREFLIGHT_APPROVAL_MESSAGE =
  'bkb.config.json changed and its preflight commands wait for your decision. Review them under Project › Config.';

// What the file holds that the build tools do not already do by themselves. An ID, scheme,
// variant or configuration equal to the tools' default is not passed on: older Expo and React
// Native CLIs may not know the flag, and the default needs none.
async function buildSettings(project: Project, file: PairingFileState): Promise<BuildSettings> {
  const detected = await detectAppIds(project.root);
  const build: BuildSettings = {};
  const android = file.android;
  if (android && android.variant !== DEFAULT_ANDROID_VARIANT)
    build.androidVariant = android.variant;
  if (android && android.id !== PLACEHOLDER_APP_ID && android.id !== detected.android)
    build.appId = android.id;
  const ios = file.ios;
  if (ios?.scheme && ios.scheme !== (await detectIosScheme(project.root)))
    build.iosScheme = ios.scheme;
  if (ios && ios.configuration !== DEFAULT_IOS_CONFIGURATION)
    build.iosConfiguration = ios.configuration;
  if (file.env) build.env = file.env;
  return build;
}

// The file an action goes by: the file itself, or the last approved copy of it once the owner
// rejected a change. With no approved copy, the file without its preflight commands.
export function effectiveFile(
  project: Project,
  file: PairingFileState | undefined,
): PairingFileState | undefined {
  if (file?.approval !== 'rejected') return file;
  const held = project.configApproval?.config;
  if (held)
    return { ...stateOfJson(project, JSON.parse(held) as PairingJson), approval: 'approved' };
  const rest = { ...file };
  delete rest.preflight;
  return rest;
}

// The project as one action sees it: the build settings and the approved preflight commands of
// its file. An unreadable file, or commands still waiting for the owner, stop the action. The
// copy is never saved.
export async function withFileSettings(
  project: Project,
  file: PairingFileState | undefined,
): Promise<Project> {
  if (file?.status === 'invalid') throw new Error(file.problem ?? INVALID_CONFIG);
  // Commands with no decision on record are as unapproved as pending ones.
  if (file?.preflight?.length && (file.approval ?? 'pending') === 'pending')
    throw new Error(PREFLIGHT_APPROVAL_MESSAGE);
  const used = effectiveFile(project, file);
  if (!used) return project;
  return {
    ...project,
    build: await buildSettings(project, used),
    ...(used.preflight?.length ? { preflight: used.preflight } : {}),
  };
}

// The IDs and variant the preflight commands see, beside the project's own `env`.
export function preflightIds(file: PairingFileState | undefined): Record<string, string> {
  return {
    ...(file?.android
      ? { BKB_ANDROID_ID: file.android.id, BKB_VARIANT: file.android.variant }
      : {}),
    ...(file?.ios ? { BKB_IOS_ID: file.ios.id } : {}),
  };
}
