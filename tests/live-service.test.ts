import { describe, expect, it } from 'vitest';
import type { AgentSnapshot, Device, LiveFrame } from '../packages/protocol/src';
import { LiveService } from '../apps/desktop/src/main/live-service';
import type { LiveBackend } from '../apps/desktop/src/main/live-service';

const device: Device = {
  id: 'android:emulator-5554',
  name: 'Pixel 9 Pro',
  platform: 'android',
  kind: 'emulator',
  status: 'connected',
};
const snapshot = (): Promise<AgentSnapshot> =>
  Promise.resolve({ devices: [device] } as unknown as AgentSnapshot);

// A backend whose frames count up from 1, like a freshly opened emulator stream.
function fakeBackend(): LiveBackend & { closed: boolean; push: () => void } {
  let latest: LiveFrame | undefined;
  const backend = {
    closed: false,
    push: () => {
      const sequence = (latest?.sequence ?? 0) + 1;
      latest = { kind: 'rgba', sequence, width: 1, height: 1, data: new Uint8Array(4) };
    },
    frame: (after: number) => (latest && latest.sequence > after ? latest : null),
    touch: () => Promise.resolve(),
    key: () => Promise.resolve(),
    navigate: () => Promise.resolve(),
    resize: () => undefined,
    close: () => {
      backend.closed = true;
    },
  };
  return backend;
}

// Opens resolve in the order the test releases them.
function controlledOpener() {
  const opened: Array<ReturnType<typeof fakeBackend>> = [];
  const releases: Array<() => void> = [];
  const open = (): Promise<LiveBackend> =>
    new Promise((resolve) => {
      const backend = fakeBackend();
      opened.push(backend);
      releases.push(() => resolve(backend));
    });
  return { opened, releases, open };
}

describe('live mirror sessions', () => {
  it('closes a backend whose start was overtaken by a newer one', async () => {
    const opener = controlledOpener();
    const live = new LiveService(snapshot, opener.open);
    const first = live.mirror(device.id, 540);
    const second = live.mirror(device.id, 540);
    await new Promise((resolve) => setTimeout(resolve, 0));
    opener.releases[1]?.();
    opener.releases[0]?.();
    expect((await second).available).toBe(true);
    expect((await first).available).toBe(false);
    expect(opener.opened.map((backend) => backend.closed)).toEqual([true, false]);
  });

  it('closes a backend that finishes opening after a stop', async () => {
    const opener = controlledOpener();
    const live = new LiveService(snapshot, opener.open);
    const started = live.mirror(device.id, 540);
    await new Promise((resolve) => setTimeout(resolve, 0));
    live.stop();
    opener.releases[0]?.();
    expect((await started).available).toBe(false);
    expect(opener.opened[0]?.closed).toBe(true);
    expect(live.frame(0)).toBeNull();
  });

  it('pauses with a hidden window and resumes with growing frame numbers', async () => {
    const backends: Array<ReturnType<typeof fakeBackend>> = [];
    const live = new LiveService(snapshot, () => {
      const backend = fakeBackend();
      backends.push(backend);
      return Promise.resolve(backend);
    });
    await live.mirror(device.id, 540);
    backends[0]?.push();
    backends[0]?.push();
    expect(live.frame(0)?.sequence).toBe(2);
    live.pause();
    expect(backends[0]?.closed).toBe(true);
    expect(live.frame(2)).toBeNull();
    await live.resume();
    backends[1]?.push();
    // The renderer still asks for frames after 2; the reopened stream's first frame is newer.
    expect(live.frame(2)?.sequence).toBe(3);
    await live.resume();
    expect(backends).toHaveLength(2);
  });

  it('does not resume after an explicit stop', async () => {
    const backends: Array<ReturnType<typeof fakeBackend>> = [];
    const live = new LiveService(snapshot, () => {
      const backend = fakeBackend();
      backends.push(backend);
      return Promise.resolve(backend);
    });
    await live.mirror(device.id, 540);
    live.pause();
    live.stop();
    await live.resume();
    expect(backends).toHaveLength(1);
  });
});

describe('input to a mirror with no app bound', () => {
  const touch = { type: 'touch', x: 0.5, y: 0.5, pressure: 1 };

  function mirrorOf(devices: Device[]) {
    let current = devices;
    const sent: string[] = [];
    const backend = { ...fakeBackend(), touch: () => Promise.resolve(void sent.push('touch')) };
    const live = new LiveService(
      () => Promise.resolve({ devices: current } as unknown as AgentSnapshot),
      () => Promise.resolve(backend),
    );
    return { live, sent, setDevices: (next: Device[]) => (current = next) };
  }

  it('reaches the selected Android device', async () => {
    const { live, sent } = mirrorOf([device]);
    expect(await live.mirror(device.id, 540)).toEqual({ available: true, input: true });
    await live.input(touch);
    expect(sent).toEqual(['touch']);
  });

  it('is refused once the device is no longer connected', async () => {
    const { live, sent, setDevices } = mirrorOf([device]);
    await live.mirror(device.id, 540);
    setDevices([{ ...device, status: 'disconnected' }]);
    await expect(live.input(touch)).rejects.toThrow('The device is not connected.');
    expect(sent).toEqual([]);
  });

  it('offers no input for an Apple Simulator, which has no input path', async () => {
    const simulator: Device = {
      ...device,
      id: 'ios:booted',
      platform: 'ios',
      kind: 'simulator',
    };
    const { live } = mirrorOf([simulator]);
    expect(await live.mirror(simulator.id, 540)).toEqual({ available: true, input: false });
  });
});
