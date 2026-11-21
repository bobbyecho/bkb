export type RenderCategory = 'props' | 'state' | 'hooks' | 'context';
export type RenderPreview =
  | { status: 'available' | 'truncated'; format: 'javascript-preview'; text: string }
  | { status: 'redacted' }
  | { status: 'unavailable' | 'omitted'; reason: string };
export type RenderCause =
  | { kind: RenderCategory; confidence: 'observed' }
  | { kind: 'parent'; confidence: 'possible'; parentInstanceId: string }
  | { kind: 'unknown'; reason: string };
export interface RenderChange {
  category: RenderCategory;
  field: string;
  comparison: 'value-changed' | 'reference-only';
  before: RenderPreview;
  after: RenderPreview;
}
export interface RenderSource {
  file: string;
  line: number;
  column: number;
  basis: 'babel-metadata' | 'react-debug-source';
}
export type RenderEvent = { baselineId: string; instanceId: string } & (
  | { kind: 'renders.unmounted' }
  | {
      kind: 'renders.committed';
      displayName: string;
      phase: 'mount' | 'update';
      renderCount: number;
      mountCount: number;
      causes: RenderCause[];
      changes: RenderChange[];
      truncated: boolean;
      backend: string;
      rendererId: string;
      source?: RenderSource | undefined;
    }
);
export interface RenderTrackingState {
  status: 'idle' | 'tracking' | 'unavailable' | 'disabled';
  reason: string;
  backends: string[];
  overlay?: RenderHighlightState | undefined;
}
export interface RenderHighlightSettings {
  mode: 'off' | 'outline' | 'flash';
  holdMs: number;
  intensity: number;
}
export interface RenderHighlightState extends RenderHighlightSettings {
  effectiveMode: 'off' | 'outline' | 'flash';
  reducedMotion: boolean;
  hostReady: boolean;
}
export interface RenderHostTarget {
  tag: number;
  clips: number[];
}
export type RenderWork =
  | { kind: 'status'; active: boolean }
  | { kind: 'unmount'; instanceId: string }
  | { kind: 'update'; instanceId: string; targets: RenderHostTarget[] };
export interface RenderProvider {
  readonly enabled: boolean;
  readonly instanceId: string;
  start(baselineId: string): RenderTrackingState;
  stop(): RenderTrackingState;
  reset(baselineId: string): RenderTrackingState;
  subscribe(receive: (event: RenderEvent) => void): () => void;
  dispose(): void;
  subscribeWork?(receive: (work: RenderWork) => void): () => void;
  bindOverlay?(configure: (settings: RenderHighlightSettings) => RenderHighlightState): () => void;
  configureOverlay?(settings: RenderHighlightSettings): RenderHighlightState | undefined;
}
