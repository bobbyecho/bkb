import type { JsonValue } from './wire';
export type InterfaceOrientation =
  'portrait' | 'portrait-upside-down' | 'landscape-left' | 'landscape-right';
export interface InspectorGeometry {
  root: { pageX: number; pageY: number; width: number; height: number };
  pixelRatio: number;
  screen: { width: number; height: number };
  interfaceOrientation?: InterfaceOrientation | undefined;
  rootId?: string | undefined;
}
export interface InspectorSource {
  file: string;
  line: number;
  column: number;
}
export interface InspectorSelection {
  hierarchy: Array<{ name: string; source?: InspectorSource | undefined }>;
  selectedIndex: number;
  props: JsonValue;
  source?: InspectorSource | undefined;
  frame: { left: number; top: number; width: number; height: number };
}
export interface InspectorProvider {
  readonly instanceId: string;
  readonly enabled: boolean;
  measure(): Promise<InspectorGeometry>;
  inspect(x: number, y: number, index?: number): Promise<InspectorSelection>;
  dispose(): void;
}
