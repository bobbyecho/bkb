import { afterEach, describe, expect, it, vi } from 'vitest';
import { symbolicateFrame } from '../apps/desktop/src/main/metro-symbolicate';
import type { Project } from '../packages/protocol/src/models';

function project(workspaceId: string, metroEndpoints: string[] = []): Project {
  return {
    id: workspaceId,
    workspaceId,
    name: workspaceId,
    root: '/app/' + workspaceId,
    framework: 'react-native',
    reactNativeVersion: '0.70.0',
    token: 't',
    metroEndpoints,
  };
}

const frame = {
  file: 'http://localhost:8084/index.bundle?platform=android&dev=true',
  line: 10,
  column: 5,
};
const mapped = { stack: [{ file: '/app/mine/App.tsx', lineNumber: 12, column: 3 }] };

function calledUrl(argument: unknown): string {
  return (argument as URL).href;
}

afterEach(() => vi.unstubAllGlobals());

const running = (): Promise<boolean> => Promise.resolve(true);

describe('symbolicating a frame without a saved Metro endpoint', () => {
  it('uses the frame’s own loopback Metro and maps the location', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(mapped)));
    vi.stubGlobal('fetch', fetcher);
    const mine = project('mine');
    const result = await symbolicateFrame(mine, frame, [mine], running);
    expect(result).toEqual({ file: '/app/mine/App.tsx', line: 12, column: 4 });
    expect(calledUrl(fetcher.mock.calls[0]?.[0])).toBe('http://127.0.0.1:8084/symbolicate');
  });

  it('uses ::1 when Metro runs only there', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(mapped)));
    vi.stubGlobal('fetch', fetcher);
    const onlyIpv6 = (endpoint: string): Promise<boolean> =>
      Promise.resolve(endpoint.includes('[::1]'));
    await symbolicateFrame(project('mine'), frame, [], onlyIpv6);
    expect(calledUrl(fetcher.mock.calls[0]?.[0])).toBe('http://[::1]:8084/symbolicate');
  });

  it('posts nothing when no Metro runs on the frame’s port', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const stopped = (): Promise<boolean> => Promise.resolve(false);
    await expect(symbolicateFrame(project('mine'), frame, [], stopped)).rejects.toThrow(
      /No Metro is running/,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reports a Metro that could not symbolicate', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response('no', { status: 500 })));
    vi.stubGlobal('fetch', fetcher);
    await expect(symbolicateFrame(project('mine'), frame, [], running)).rejects.toThrow(
      /could not/,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('refuses a Metro another workspace owns, without contacting it', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const other = project('other', ['http://127.0.0.1:8084']);
    await expect(symbolicateFrame(project('mine'), frame, [other], running)).rejects.toThrow(
      /another workspace/,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('maps the emulator host alias to the machine’s loopback', async () => {
    const fetcher = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(mapped)));
    vi.stubGlobal('fetch', fetcher);
    await symbolicateFrame(
      project('mine'),
      { ...frame, file: 'http://10.0.2.2:8084/index.bundle?dev=true' },
      [],
      running,
    );
    expect(calledUrl(fetcher.mock.calls[0]?.[0])).toBe('http://127.0.0.1:8084/symbolicate');
  });

  it('still refuses a non-local bundle host', async () => {
    await expect(
      symbolicateFrame(
        project('mine'),
        { ...frame, file: 'http://example.com/a.bundle' },
        [],
        running,
      ),
    ).rejects.toThrow(/not a local/);
  });
});
