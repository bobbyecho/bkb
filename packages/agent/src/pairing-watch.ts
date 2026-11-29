import { watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { PAIRING_FILE } from '@bkb/protocol/bkb-config';
import type { Project } from '@bkb/protocol';

const SETTLE_MS = 200;

// Tells the agent when a project's bkb.config.json changes on disk (an edit by hand, a git
// pull), so Setup shows what the file holds now. The folder is watched, not the file: editors
// and Git replace the file instead of writing into it.
export class PairingWatcher {
  private readonly watchers = new Map<string, FSWatcher>();
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly changed: (workspaceId: string) => void) {}

  watch(project: Project): void {
    this.unwatch(project.workspaceId);
    try {
      const watcher = watch(project.root, { persistent: false }, (_event, name) => {
        if (name !== null && name !== PAIRING_FILE) return;
        this.settle(project.workspaceId);
      });
      watcher.on('error', () => this.unwatch(project.workspaceId));
      this.watchers.set(project.workspaceId, watcher);
    } catch {
      // The folder is gone or cannot be watched; Setup reads the file again on every action.
    }
  }

  private settle(workspaceId: string): void {
    clearTimeout(this.timers.get(workspaceId));
    this.timers.set(
      workspaceId,
      setTimeout(() => {
        this.timers.delete(workspaceId);
        this.changed(workspaceId);
      }, SETTLE_MS),
    );
  }

  unwatch(workspaceId: string): void {
    this.watchers.get(workspaceId)?.close();
    this.watchers.delete(workspaceId);
    clearTimeout(this.timers.get(workspaceId));
    this.timers.delete(workspaceId);
  }

  close(): void {
    for (const workspaceId of [...this.watchers.keys()]) this.unwatch(workspaceId);
  }
}
