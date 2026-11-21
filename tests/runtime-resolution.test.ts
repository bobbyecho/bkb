import { describe, expect, it } from 'vitest';
import { resolveRuntime, runtimeCandidates } from '../apps/desktop/src/renderer/workspace-context';
import type { TargetLike } from '../apps/desktop/src/renderer/workspace-context';

function target(id: string, change: Partial<TargetLike> = {}): TargetLike {
  return {
    id,
    workspaceId: 'workspace',
    appId: 'com.app',
    kind: 'runtime',
    source: 'sdk',
    status: 'connected',
    ...change,
  };
}

describe('runtime candidates', () => {
  it('keeps live app runtimes for the device, including bound and unreported ones', () => {
    const targets = [
      target('bound', { binding: { deviceId: 'android:a' } }),
      target('other-device', { deviceId: 'android:b' }),
      target('unreported'),
      target('old', { status: 'disconnected' }),
      target('bundler', { kind: 'bundler' }),
      target('elsewhere', { workspaceId: 'other' }),
    ];
    expect(
      runtimeCandidates(targets, 'workspace', 'android:a', 'all').map((entry) => entry.id),
    ).toEqual(['bound', 'unreported']);
  });
});

describe('runtime resolution', () => {
  it('keeps an explicit live choice', () => {
    const live = [target('a'), target('b')];
    expect(resolveRuntime(live, live, 'b')).toBe('b');
  });

  it('follows the only live runtime', () => {
    const live = [target('new')];
    expect(resolveRuntime([target('gone', { status: 'disconnected' }), ...live], live, 'all')).toBe(
      'new',
    );
  });

  it('follows a reloaded app to its replacement runtime', () => {
    const old = target('old', { status: 'disconnected' });
    const live = [target('new'), target('other', { appId: 'com.other' })];
    expect(resolveRuntime([old, ...live], live, 'old')).toBe('new');
  });

  it('falls back to all runtimes when the choice is ambiguous', () => {
    const live = [target('a'), target('b')];
    expect(resolveRuntime(live, live, 'missing')).toBe('all');
  });
});
