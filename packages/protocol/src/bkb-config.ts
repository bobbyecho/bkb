// The content of bkb.config.json, written by the desktop app and by `bkb init`.
// This file must stay free of Node-only APIs: the SDK and the CLI (Node 14) import it too.

// Fixed port of the desktop SDK listener. It sits outside Metro (8081-8120), React DevTools
// (8097) and Expo (19000-19002), so a project file can omit the endpoint.
export const DEFAULT_SDK_PORT = 8347;
export const DEFAULT_SDK_ENDPOINT = `ws://127.0.0.1:${DEFAULT_SDK_PORT}`;
export const PAIRING_FILE = 'bkb.config.json';
export const PLACEHOLDER_APP_ID = 'replace.with.your.application.id';
export const APP_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_-]*)+$/;

export const NOT_REACT_NATIVE_MESSAGE =
  'Choose an application folder with a react-native dependency.';

export interface BkbConfigFile {
  projectId: string;
  token: string;
  app: { id: string; name: string };
  metro?: { port: number };
  // An override, present only when the listener is not on the default port (LAN setup).
  connection?: { endpoint: string };
}

export interface BkbConfigFields {
  projectId: string;
  token: string;
  appId: string;
  appName: string;
  metroPort?: number | undefined;
  endpoint?: string | undefined;
}

export function buildBkbConfig(fields: BkbConfigFields): BkbConfigFile {
  const config: BkbConfigFile = {
    projectId: fields.projectId,
    token: fields.token,
    app: { id: fields.appId, name: fields.appName },
  };
  if (fields.metroPort) config.metro = { port: fields.metroPort };
  if (fields.endpoint && fields.endpoint !== DEFAULT_SDK_ENDPOINT)
    config.connection = { endpoint: fields.endpoint };
  return config;
}
