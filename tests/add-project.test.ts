import { describe, expect, it, vi } from 'vitest';
import type { AgentSnapshot } from '../packages/protocol/src';
import { addProjectAndSelect } from '../apps/desktop/src/renderer/add-project';

const snapshotOf = (...ids: string[]): AgentSnapshot =>
  ({ projects: ids.map((workspaceId) => ({ workspaceId })) }) as unknown as AgentSnapshot;

// Mirrors useAgent: the operation's snapshot is stored before `run` resolves.
function recordingRun(): {
  run: Parameters<typeof addProjectAndSelect>[0];
  steps: string[];
} {
  const steps: string[] = [];
  return {
    steps,
    run: async (operation) => {
      const next = await operation();
      if (next) steps.push('stored');
    },
  };
}

describe('addProjectAndSelect', () => {
  it('selects the new project after the snapshot that holds it is stored', async () => {
    const { run, steps } = recordingRun();
    const select = vi.fn((id: string) => steps.push(`select ${id}`));
    await addProjectAndSelect(run, snapshotOf('a', 'b'), select, () =>
      Promise.resolve(snapshotOf('a', 'b', 'c')),
    );
    expect(steps).toEqual(['stored', 'select c']);
  });

  it('leaves the selection alone when the dialog is cancelled', async () => {
    const select = vi.fn();
    await addProjectAndSelect(recordingRun().run, snapshotOf('a'), select, () =>
      Promise.resolve(null),
    );
    expect(select).not.toHaveBeenCalled();
  });

  it('leaves the selection alone for a folder BKB already holds', async () => {
    const select = vi.fn();
    await addProjectAndSelect(recordingRun().run, snapshotOf('a', 'b'), select, () =>
      Promise.resolve(snapshotOf('a', 'b')),
    );
    expect(select).not.toHaveBeenCalled();
  });

  it('selects nothing when adding fails', async () => {
    const select = vi.fn();
    const failing: Parameters<typeof addProjectAndSelect>[0] = async (operation) => {
      await operation().catch(() => undefined);
    };
    await addProjectAndSelect(failing, snapshotOf('a'), select, () =>
      Promise.reject(new Error('Not a React Native project.')),
    );
    expect(select).not.toHaveBeenCalled();
  });
});
