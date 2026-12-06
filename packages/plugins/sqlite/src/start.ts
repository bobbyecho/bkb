import type { DetectedLibrary, PluginProvider } from '@bkbdev/core/register';
import { expoSqliteAdapter } from './adapters/expo-sqlite';
import { opSqliteAdapter } from './adapters/op-sqlite';
import { sqliteStorageAdapter } from './adapters/sqlite-storage';
import { createCapture } from './capture';
import { handleSqliteCommand } from './commands';
import { droppedSqliteEvents, onSqliteEvent, publishSnapshot, sqliteState } from './hub';
import type { SqliteAdapter } from './types';

export const ADAPTERS: SqliteAdapter[] = [expoSqliteAdapter, opSqliteAdapter, sqliteStorageAdapter];

// Loads the library and patches it. A library whose version is not supported, or that fails to
// load (its native part is missing), is reported without an adapter and left alone.
function installAdapter(adapter: SqliteAdapter, library: DetectedLibrary): boolean {
  if (!adapter.supports(library.version)) return false;
  try {
    adapter.install(library.load(), createCapture(adapter.package));
    return true;
  } catch {
    return false;
  }
}

// Installs the adapter of every library the Babel plugin found and reports them. Runs once per
// JavaScript runtime; a library the plugin has no adapter for is not in `libraries`.
export function startSqlite(libraries: DetectedLibrary[], adapters = ADAPTERS): void {
  const state = sqliteState();
  if (state.started) return;
  state.started = true;
  for (const adapter of adapters) {
    const library = libraries.find((candidate) => candidate.package === adapter.package);
    if (!library) continue;
    state.libraries.push({
      package: adapter.package,
      version: library.version ? library.version.slice(0, 64) : null,
      adapter: installAdapter(adapter, library),
    });
  }
  publishSnapshot();
}

// Hands the events to the logger, which sends them on `bkb.sqlite`, and serves BKB's reads.
export function sqliteProvider(): PluginProvider {
  return {
    capability: 'sqlite',
    instanceId: 'sqlite-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    subscribe: (listener) => onSqliteEvent((event) => listener(event)),
    handleCommand: handleSqliteCommand,
    droppedCount: droppedSqliteEvents,
  };
}
