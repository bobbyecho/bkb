import { read } from './access';
export interface RenderBackend {
  name: string;
  flag: 'effectTag' | 'flags';
  contextValues: boolean;
}
export function renderBackend(renderer: unknown): RenderBackend | undefined {
  const version = read(renderer, 'version');
  if (typeof version !== 'string') return;
  if (/^16\.\d+\.\d+(?:$|-)/.test(version) && Number(version.split('.')[1]) >= 11)
    return { name: 'react16-effect-tag-v1', flag: 'effectTag', contextValues: false };
  if (/^17\.\d+\.\d+(?:$|-)/.test(version))
    return { name: 'react17-flags-v1', flag: 'flags', contextValues: false };
  if (/^18\.\d+\.\d+(?:$|-)/.test(version))
    return { name: 'react18-flags-v1', flag: 'flags', contextValues: true };
  if (/^19\.\d+\.\d+(?:$|-)/.test(version))
    return { name: 'react19-flags-v1', flag: 'flags', contextValues: true };
  return undefined;
}
export function component(fiber: unknown): boolean {
  return [0, 1, 11, 15].indexOf(Number(read(fiber, 'tag'))) >= 0;
}
export function worked(fiber: unknown, backend: RenderBackend): boolean {
  const flags = read(fiber, backend.flag);
  return typeof flags === 'number' && (flags & 1) === 1;
}
export function displayName(fiber: unknown): string {
  const type = read(fiber, 'type');
  const name =
    read(type, 'displayName') ??
    read(type, 'name') ??
    read(read(type, 'render'), 'displayName') ??
    read(read(type, 'render'), 'name');
  return typeof name === 'string' && name ? name.slice(0, 128) : 'Anonymous';
}
