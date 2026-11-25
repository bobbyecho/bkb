import { describe, expect, it } from 'vitest';
import type { MetroServer } from '../packages/protocol/src/models';
import { metroActions, rowActions, shortPath } from '../apps/desktop/src/renderer/metro-rows';

const server = (overrides: Partial<MetroServer>): MetroServer => ({
  port: 8081,
  endpoint: 'http://127.0.0.1:8081',
  origin: 'external',
  status: 'running',
  ...overrides,
});

const ids = (actions: Array<{ id: string }>): string[] => actions.map((action) => action.id);

describe('Metro row actions', () => {
  it('offers Stop as the primary action of a running Metro', () => {
    const row = rowActions(
      server({ canStop: true, pid: 4312, saved: true, workspaceId: 'w1', reservedBy: 'w1' }),
    );
    expect(row.primary?.id).toBe('stop');
    expect(row.forceStop).toBeUndefined();
    expect(ids(row.menu)).toEqual(['reconnect', 'open-console', 'copy-url', 'move-port', 'forget']);
  });

  it('puts Restart first in the menu of a Metro BKB started', () => {
    const row = rowActions(
      server({ origin: 'bkb', canStop: true, workspaceId: 'w1', reservedBy: 'w1' }),
    );
    expect(row.primary?.id).toBe('stop');
    expect(ids(row.menu)).toEqual(['restart', 'open-console', 'copy-url', 'move-port']);
    expect(row.menu.find((action) => action.id === 'move-port')?.disabledReason).toMatch(/Stop/);
  });

  it('offers Reconnect as the primary action of a saved endpoint that is not running', () => {
    const row = rowActions(server({ status: 'not-running', saved: true, workspaceId: 'w1' }));
    expect(row.primary?.id).toBe('reconnect');
    expect(ids(row.menu)).toEqual(['open-console', 'copy-url', 'forget']);
    expect(row.menu[0]?.disabledReason).toBe('This Metro is not running.');
  });

  it('lets a free reserved port be forgotten and a foreign program on it be stopped', () => {
    const reserved = rowActions(
      server({ status: 'not-running', reservedBy: 'w1', workspaceId: 'w1' }),
    );
    expect(reserved.primary).toBeUndefined();
    expect(ids(reserved.menu)).toEqual(['open-console', 'copy-url', 'move-port', 'forget']);
    const occupied = rowActions(
      server({ status: 'occupied', occupant: { name: 'postgres', pid: 9 }, reservedBy: 'w1' }),
    );
    expect(occupied.primary?.id).toBe('stop');
    expect(occupied.primary?.label).toBe('Stop process');
    expect(occupied.primary?.confirm?.body).toContain('postgres (pid 9)');
  });

  it('shows Force stop as its own button once a stop stalls, with Forget always last', () => {
    const row = rowActions(
      server({ canStop: true, stopStalled: true, saved: true, workspaceId: 'w1' }),
    );
    expect(row.primary).toBeUndefined();
    expect(row.forceStop?.id).toBe('force-stop');
    expect(row.menu[row.menu.length - 1]?.id).toBe('forget');
  });

  it('keeps every agent action for the detail pane', () => {
    const all = metroActions(server({ canStop: true, saved: true, workspaceId: 'w1' }));
    expect(ids(all)).toEqual(['stop', 'reconnect', 'open-console', 'copy-url', 'forget']);
  });

  it('shortens a long project folder to its last two folders', () => {
    expect(shortPath('/Users/me/code/personal/bkb/fixtures/rn-070')).toBe('…/fixtures/rn-070');
    expect(shortPath('/work/app')).toBe('/work/app');
  });
});
