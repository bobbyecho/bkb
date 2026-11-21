import { createElement, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { RenderOverlay, RenderBox, RenderOverlayFrame } from './overlay';
import type { OverlayNativeEvents } from './native-events';
import { observeNativeEvents } from './native-events';
export type { OverlayNativeEvents } from './native-events';
export interface OverlayNativeView {
  measureInWindow(receive: (x: number, y: number, width: number, height: number) => void): void;
}
export interface OverlayViewProps {
  children?: ReactNode;
  ref?: (view: OverlayNativeView | null) => void;
  pointerEvents?: 'none';
  accessible?: boolean;
  accessibilityElementsHidden?: boolean;
  importantForAccessibility?: 'no-hide-descendants';
  collapsable?: boolean;
  onLayout?: () => void;
  style?: {
    position?: 'absolute';
    top?: number;
    left?: number;
    right?: number;
    bottom?: number;
    width?: number;
    height?: number;
    borderWidth?: number;
    borderColor?: string;
    opacity?: number;
    zIndex?: number;
    overflow?: 'hidden';
  };
}
const hidden = {
  pointerEvents: 'none',
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
  collapsable: false,
} as const;
export function createRenderOverlayHost(
  View: ComponentType<OverlayViewProps>,
  overlay: RenderOverlay,
  native: OverlayNativeEvents,
): ComponentType {
  function BKBRenderOverlayHost(): ReactNode {
    const identity = useRef({});
    const nativeView = useRef<OverlayNativeView | null>(null);
    const [frame, setFrame] = useState<RenderOverlayFrame>({
      hostId: undefined,
      boxes: [],
      intensity: 1,
    });
    const attach = useCallback((view: OverlayNativeView | null) => {
      nativeView.current = view;
      if (view)
        overlay.attach(identity.current, (receive) =>
          view.measureInWindow((x, y, width, height) => receive({ x, y, width, height })),
        );
      else overlay.detach(identity.current);
    }, []);
    useLayoutEffect(() => {
      if (!overlay.enabled) return;
      attach(nativeView.current);
      const unsubscribe = overlay.subscribe(setFrame),
        removeNative = observeNativeEvents(overlay, native);
      return () => {
        unsubscribe();
        removeNative();
        overlay.detach(identity.current);
      };
    }, []);
    if (!overlay.enabled) return null;
    return createElement(
      View,
      {
        ...hidden,
        ref: attach,
        onLayout: () => overlay.invalidate(),
        style: {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 2147483647,
          overflow: 'hidden',
        },
      },
      ...(frame.hostId === identity.current
        ? frame.boxes.map((box) => boxElement(View, box, frame.intensity))
        : []),
    );
  }
  BKBRenderOverlayHost.displayName = 'BKBRenderOverlayHost';
  return BKBRenderOverlayHost;
}
function boxElement(
  View: ComponentType<OverlayViewProps>,
  box: RenderBox,
  intensity: number,
): ReactNode {
  return createElement(
    View,
    {
      ...hidden,
      key: box.instanceId,
      style: {
        position: 'absolute',
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        borderWidth: 4,
        borderColor: '#ffffff',
        opacity: intensity,
      },
    },
    createElement(View, {
      ...hidden,
      style: {
        position: 'absolute',
        left: -2,
        top: -2,
        right: -2,
        bottom: -2,
        borderWidth: 2,
        borderColor: '#d30068',
      },
    }),
  );
}
