import { automaticImage, installAutomaticImages } from '../packages/sdk/src/images/automatic';
import { createElement, createRef, forwardRef } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createTrackedImage } from '../packages/sdk/src/images/react';
import type { ImageDiagnostics } from '../packages/sdk/src/images/client';
import type { ImageObservation } from '../packages/protocol/src/image-provider';

function renderedImage(enabled = true) {
  const events: ImageObservation[] = [];
  let observed: Record<string, unknown> = {};
  let forwarded: unknown;
  const Component = forwardRef<unknown, { source?: unknown; [name: string]: unknown }>(
    (props, ref) => {
      observed = props;
      forwarded = ref;
      return createElement('span');
    },
  );
  const diagnostics: ImageDiagnostics = {
    enabled,
    active: () => true,
    emit: (_provider, event) => events.push(event),
    subscribe: () => () => undefined,
    disconnect: () => undefined,
    getDroppedEventCount: () => 0,
  };
  const Image = createTrackedImage<{ source?: unknown; [name: string]: unknown }>(
    Component,
    diagnostics,
  );
  return { Image, Component, diagnostics, events, props: () => observed, ref: () => forwarded };
}
function invoke(
  props: Record<string, unknown>,
  name: string,
  receiver: unknown,
  arguments_: unknown[],
): unknown {
  const callback = props[name];
  if (typeof callback !== 'function') throw new Error('Callback missing');
  return Reflect.apply(callback, receiver, arguments_) as unknown;
}
it('preserves callback arguments, this, return values, refs, source identity and original exceptions', () => {
  const image = renderedImage();
  const ref = createRef<unknown>();
  const source = { uri: 'https://host/a' };
  const receiver = {};
  const originalError = new Error('application callback');
  const arguments_ = [{ nativeEvent: {} }, 'extra'];
  let observedArguments: unknown[] = [];
  const receivers: unknown[] = [];
  const props = {
    source,
    ref,
    testID: 'original-image',
    bkbSource: { file: 'App.js', line: 1, column: 1 },
    onLoadStart: function (this: unknown, ...args: unknown[]) {
      observedArguments = args;
      receivers.push(this);
      return 'callback-result';
    },
    onError: () => {
      throw originalError;
    },
  };
  renderToString(createElement(image.Image, props));
  expect(image.props().source).toBe(source);
  expect(image.ref()).toBe(ref);
  expect(image.props().testID).toBe('original-image');
  expect(image.props()).not.toHaveProperty('bkbSource');
  expect(invoke(image.props(), 'onLoadStart', receiver, arguments_)).toBe('callback-result');
  expect(observedArguments).toEqual(arguments_);
  expect(observedArguments[0]).toBe(arguments_[0]);
  expect(receivers[0]).toBe(receiver);
  expect(() => invoke(image.props(), 'onError', receiver, arguments_)).toThrow(originalError);
  expect(image.events.map((event) => event.kind)).toEqual(['images.started', 'images.finished']);
});
it('preserves disabled props and callback identities without reading image source descriptors', () => {
  const image = renderedImage(false);
  const callback = () => undefined;
  const source = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('Disabled image inspected source');
      },
    },
  );
  renderToString(createElement(image.Image, { source, onLoad: callback, bkbThumbnail: 'private' }));
  expect(image.props().source).toBe(source);
  expect(image.props().onLoad).toBe(callback);
  expect(image.props()).not.toHaveProperty('bkbThumbnail');
  expect(image.events).toEqual([]);
});

it('automatically observes transformed component types while preserving refs, callbacks and layout evidence', () => {
  const image = renderedImage();
  const Automatic = automaticImage(image.Component, 'react-native-image');
  expect(automaticImage(image.Component, 'react-native-image')).toBe(Automatic);
  const release = installAutomaticImages(image.diagnostics, { pixelRatio: 2 });
  const reference = createRef<unknown>();
  const layout = { nativeEvent: { layout: { width: 24, height: 16 } } };
  const callback = (event: unknown) => event;
  try {
    renderToString(
      createElement(Automatic, {
        source: { uri: 'https://host/a' },
        ref: reference,
        ...{ onLayout: callback },
      }),
    );
    expect(image.ref()).toBe(reference);
    expect(invoke(image.props(), 'onLayout', undefined, [layout])).toBe(layout);
    invoke(image.props(), 'onLoadStart', undefined, []);
    invoke(image.props(), 'onLoad', undefined, [
      { nativeEvent: { source: { width: 48, height: 32 } } },
    ]);
    expect(image.events.at(-1)).toMatchObject({
      kind: 'images.finished',
      naturalSize: { width: 48, height: 32 },
      displaySize: { width: 24, height: 16 },
      pixelRatio: 2,
    });
    expect(image.props()).not.toHaveProperty('bkbPixelRatio');
  } finally {
    release();
  }
});
