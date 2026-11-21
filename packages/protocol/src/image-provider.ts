export interface ImageProvider {
  providerId: 'react-native-image' | 'expo-image';
  providerInstanceId: string;
  providerVersion: string;
  instrumentation?: 'explicit-wrappers' | 'babel-jsx' | undefined;
  coverage: Array<'lifecycle' | 'dimensions' | 'progress' | 'cache'>;
}
export interface ImageScope {
  kind: 'runtime';
  projectId: string;
  workspaceId: string;
  targetId: string;
  runtimeInstanceId: string;
}
export interface ImageSourceLocation {
  file: string;
  line: number;
  column: number;
}
export type ImagePreview =
  | { status: 'available'; format: 'text'; text: string }
  | { status: 'redacted' }
  | { status: 'unavailable'; reason: string };
export interface ImageIdentity {
  instanceId: string;
  sourceRevision: number;
  loadId: string;
}
export interface ImageDimensions {
  width: number;
  height: number;
}
export type ImageObservation =
  | (ImageIdentity & {
      kind: 'images.started';
      source: ImagePreview;
      sourceLocation?: ImageSourceLocation;
      thumbnail?: string;
    })
  | (ImageIdentity & { kind: 'images.progress'; loadedBytes: number; totalBytes?: number })
  | (ImageIdentity & {
      kind: 'images.finished';
      outcome: 'succeeded' | 'failed' | 'incomplete' | 'cancelled';
      reason?: string;
      durationMs?: number;
      naturalSize?: ImageDimensions;
      displaySize?: ImageDimensions;
      pixelRatio?: number;
      encodedBytes?: number;
      cache?: 'memory' | 'disk' | 'network' | 'other';
    });
export interface ImageCaptureCommand {
  diagnosticsVersion: 1;
  type: 'command';
  tool: 'images';
  scope: ImageScope;
  provider: Pick<ImageProvider, 'providerId' | 'providerInstanceId' | 'providerVersion'>;
  requestId: string;
  captureId: string;
  issuedAtUnixMs: number;
  expiresAtUnixMs: number;
  command: { operation: 'images.start' | 'images.stop' };
}
