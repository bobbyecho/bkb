import {
  DEFAULT_ANDROID_VARIANT,
  DEFAULT_IOS_CONFIGURATION,
  PLACEHOLDER_APP_ID,
} from '@bkb/protocol/bkb-config';
import type { BuildSettings, PairingFileState, Project } from '@bkb/protocol';
import { detectAppIds, detectIosScheme } from './app-id';

export const PREFLIGHT_APPROVAL_MESSAGE =
  'The preflight commands in bkb.config.json need your approval. Review them under Build settings in Setup.';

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

// The project as one action sees it: the build settings and the approved preflight commands its
// file holds now. Commands the owner has not approved stop the action. The copy is never saved.
export async function withFileSettings(
  project: Project,
  file: PairingFileState | undefined,
): Promise<Project> {
  if (!file) return project;
  if (file.preflight?.length && !file.preflightApproved)
    throw new Error(PREFLIGHT_APPROVAL_MESSAGE);
  return {
    ...project,
    build: await buildSettings(project, file),
    ...(file.preflight?.length ? { preflight: file.preflight } : {}),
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
