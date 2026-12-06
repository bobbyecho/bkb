import type { BkbPlugin } from '@bkbdev/core/register';
import type { TrackMeta } from '@bkbdev/core/plugin';

export type { TrackMeta } from '@bkbdev/core/plugin';

// Reports the statements of an op-sqlite connection to BKB and returns the same connection, or
// for `openAsync` a promise of it. The Babel plugin adds this call around `open(...)` and
// `openAsync(...)`; call it yourself only for a connection it cannot see.
export function trackOpSqlite<T>(database: T, meta?: TrackMeta): T;
export function onSqliteEvent(listener: (event: unknown) => void): () => void;
export function droppedSqliteEvents(): number;

declare const plugin: BkbPlugin;
export default plugin;
