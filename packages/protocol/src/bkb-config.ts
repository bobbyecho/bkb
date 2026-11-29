// The content of bkb.config.json, written by the desktop app and by `bkb init`.
// This file must stay free of Node-only APIs: the SDK and the CLI (Node 14) import it too.

// Fixed port of the desktop SDK listener. It sits outside Metro (8081-8120), React DevTools
// (8097) and Expo (19000-19002), so a project file can omit the endpoint.
export const DEFAULT_SDK_PORT = 8347;
export const DEFAULT_SDK_ENDPOINT = `ws://127.0.0.1:${DEFAULT_SDK_PORT}`;
export const PAIRING_FILE = 'bkb.config.json';
export const PLACEHOLDER_APP_ID = 'replace.with.your.application.id';
// The builds BKB makes and opens when the file names no other: the Android Gradle variant and
// the Xcode configuration (Xcode names are case-sensitive).
export const DEFAULT_ANDROID_VARIANT = 'debug';
export const DEFAULT_IOS_CONFIGURATION = 'Debug';
// The format of the file, raised when its shape changes incompatibly. The folder of its JSON
// Schema (`schemas/v<version>/`) carries the same number. Format 1 had one `app` block for both
// platforms; BKB rewrites such a file as format 2.
export const CONFIG_VERSION = 2;
export const CONFIG_SCHEMA_URL =
  'https://raw.githubusercontent.com/bobbyecho/bkb/main/schemas/v2/bkb.config.schema.json';
export const APP_VARIANT_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,63}$/;
export const APP_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_-]*)+$/;

export const NOT_REACT_NATIVE_MESSAGE =
  'Choose an application folder with a react-native dependency.';

export interface AndroidConfig {
  id: string;
  variant: string;
}

export interface IosConfig {
  id: string;
  scheme?: string;
  configuration: string;
}

export interface BkbConfigFile {
  $schema: string;
  version: number;
  projectId: string;
  // The project's name in BKB.
  name: string;
  android?: AndroidConfig;
  ios?: IosConfig;
  env?: Record<string, string>;
  // Shell commands BKB runs, after the owner approves them, before a build or Metro start.
  preflight?: string[];
  // Optional overrides. BKB keeps its own Metro port and listener address in its data and
  // writes these only when the developer sets them.
  metro?: { port: number };
  connection?: { endpoint: string };
}

export interface BkbConfigFields {
  projectId: string;
  name: string;
  android?: { id: string; variant?: string | undefined } | undefined;
  ios?: { id: string; scheme?: string | undefined; configuration?: string | undefined } | undefined;
  env?: Record<string, string> | undefined;
  preflight?: string[] | undefined;
  metroPort?: number | undefined;
  endpoint?: string | undefined;
}

export function buildBkbConfig(fields: BkbConfigFields): BkbConfigFile {
  const config: BkbConfigFile = {
    $schema: CONFIG_SCHEMA_URL,
    version: CONFIG_VERSION,
    projectId: fields.projectId,
    name: fields.name,
  };
  if (fields.android)
    config.android = {
      id: fields.android.id,
      variant: fields.android.variant ?? DEFAULT_ANDROID_VARIANT,
    };
  if (fields.ios)
    config.ios = {
      id: fields.ios.id,
      ...(fields.ios.scheme ? { scheme: fields.ios.scheme } : {}),
      configuration: fields.ios.configuration ?? DEFAULT_IOS_CONFIGURATION,
    };
  if (fields.env && Object.keys(fields.env).length) config.env = fields.env;
  if (fields.preflight && fields.preflight.length) config.preflight = fields.preflight;
  if (fields.metroPort) config.metro = { port: fields.metroPort };
  if (fields.endpoint && fields.endpoint !== DEFAULT_SDK_ENDPOINT)
    config.connection = { endpoint: fields.endpoint };
  return config;
}

// What Setup saves to the file (the shape `projectSettingsSchema` checks): an absent optional
// value leaves the file's own, except `metroPort` and `endpoint`, whose absence removes the
// override.
export interface ProjectSettingsInput {
  name: string;
  android?: { id?: string | undefined; variant?: string | undefined } | undefined;
  ios?:
    | {
        id?: string | undefined;
        scheme?: string | undefined;
        configuration?: string | undefined;
      }
    | undefined;
  env: Record<string, string>;
  preflight: string[];
  metroPort?: number | undefined;
  endpoint?: string | undefined;
}
