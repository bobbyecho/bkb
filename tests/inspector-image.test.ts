import { expect, it } from 'vitest';
import type { InspectorGeometry, PreviewFrame } from '../packages/protocol/src';
import {
  normalizeInspectionFrame,
  inspectorImageRotation,
} from '../apps/desktop/src/main/inspector-image';
import { pngScreen } from '../apps/desktop/src/main/preview-capture';

const pixels =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAFklEQVR4nGP4z8DwHwyBNJD6D+aAKQCxaQ7yWFONCQAAAABJRU5ErkJggg==';
const frame: PreviewFrame = {
  sessionId: 'frame',
  sequence: 7,
  capturedAt: 1,
  width: 2,
  height: 3,
  image: 'data:image/png;base64,' + pixels,
};
const geometry: InspectorGeometry = {
  root: { pageX: 0, pageY: 0, width: 3, height: 2 },
  screen: { width: 3, height: 2 },
  pixelRatio: 1,
};

it('keeps Android and legacy portrait frames unchanged', async () => {
  const signal = new AbortController().signal;
  expect(await normalizeInspectionFrame(frame, geometry, 'android', signal)).toBe(frame);
  expect(await normalizeInspectionFrame(frame, geometry, 'ios', signal)).toBe(frame);
  expect(
    inspectorImageRotation({ ...geometry, interfaceOrientation: 'portrait-upside-down' }),
  ).toBe(180);
});

it.skipIf(process.platform !== 'darwin').each(['landscape-left', 'landscape-right'] as const)(
  'normalizes actual PNG bytes for %s and retains frame ownership metadata',
  async (interfaceOrientation) => {
    const result = await normalizeInspectionFrame(
      frame,
      { ...geometry, interfaceOrientation },
      'ios',
      new AbortController().signal,
    );
    expect(result).toMatchObject({
      width: 3,
      height: 2,
      sessionId: 'frame',
      sequence: 7,
      capturedAt: 1,
    });
    expect(pngScreen(Buffer.from(result.image.split(',')[1] ?? '', 'base64'))).toMatchObject({
      width: 3,
      height: 2,
    });
  },
);

it.skipIf(process.platform !== 'darwin')(
  'cancels normalization and rejects mismatched native dimensions',
  async () => {
    const controller = new AbortController();
    controller.abort();
    const oriented: InspectorGeometry = { ...geometry, interfaceOrientation: 'landscape-left' };
    await expect(
      normalizeInspectionFrame(frame, oriented, 'ios', controller.signal),
    ).rejects.toThrow();
    await expect(
      normalizeInspectionFrame(
        frame,
        { ...oriented, pixelRatio: 2 },
        'ios',
        new AbortController().signal,
      ),
    ).rejects.toThrow('dimensions differ');
  },
);
