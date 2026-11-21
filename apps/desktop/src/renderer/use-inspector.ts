import { useEffect, useRef, useState } from 'react';
import type {
  PreviewRequest,
  InspectionFrame,
  InspectorResult,
  NavigationPreferences,
} from '@bkb/protocol';
import { operationError } from './use-agent';
export function useElementInspector(request: PreviewRequest) {
  const [scope] = useState(request);
  const [frame, setFrame] = useState<InspectionFrame>();
  const [selection, setSelection] = useState<InspectorResult>();
  const [point, setPoint] = useState<{ x: number; y: number }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      void window.bkb.closeInspection().catch(() => undefined);
    };
  }, []);
  const perform = async (operation: () => Promise<void>): Promise<void> => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await operation();
    } catch (failure) {
      if (active.current) setError(operationError(failure));
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  };
  const capture = (): Promise<void> =>
    perform(async () => {
      setSelection(undefined);
      setFrame(undefined);
      setPoint(undefined);
      const next = await window.bkb.prepareInspection(scope);
      if (active.current) setFrame(next);
    });
  const inspect = (next: { x: number; y: number }, index?: number, open = false): Promise<void> =>
    perform(async () => {
      if (!frame) return;
      setSelection(undefined);
      setPoint(next);
      const result = await window.bkb.inspectPoint({
        id: frame.id,
        ...next,
        ...(index === undefined ? {} : { index }),
      });
      if (!active.current) return;
      setSelection(result);
      if (open) {
        if (result.navigation.status !== 'available') throw new Error(result.navigation.reason);
        await window.bkb.openInspectorSource(result.navigation.id);
      }
    });
  const openSelected = (): Promise<void> =>
    perform(async () => {
      if (selection?.navigation.status !== 'available') return;
      await window.bkb.openInspectorSource(selection.navigation.id);
    });
  return { frame, selection, point, error, busy, capture, inspect, openSelected };
}
export function useSourceBindings() {
  const [preferences, setPreferences] = useState<NavigationPreferences>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    window.bkb
      .getNavigationSettings()
      .then((settings) => {
        if (active) setPreferences(settings.preferences);
      })
      .catch((failure: unknown) => {
        if (active) setError(operationError(failure));
      });
    return () => {
      active = false;
    };
  }, []);
  return { preferences, error };
}
