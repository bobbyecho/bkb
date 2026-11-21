import { useEffect, useState } from 'react';
import type { PreviewRequest, PreviewFrame } from '@bkb/protocol';
import { operationError } from './use-agent';
export function usePreview(request: PreviewRequest) {
  const [scope] = useState(request);
  const [running, setRunning] = useState(false);
  const [frame, setFrame] = useState<PreviewFrame>();
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!running) return;
    let active = true;
    let sessionId: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = (): void => {
      if (sessionId) void window.bkb.stopPreview(sessionId).catch(() => undefined);
    };
    const capture = async (): Promise<void> => {
      try {
        sessionId ??= await window.bkb.startPreview(scope);
        if (!active) {
          stop();
          return;
        }
        const next = await window.bkb.previewFrame(sessionId);
        if (!active) return;
        setFrame(next);
        timer = setTimeout(() => {
          void capture();
        }, 1000);
      } catch (failure) {
        stop();
        if (!active) return;
        setFrame(undefined);
        setError(operationError(failure));
        setRunning(false);
      }
    };
    void capture();
    return () => {
      active = false;
      clearTimeout(timer);
      stop();
    };
  }, [running, scope]);
  useEffect(() => {
    const hidden = (): void => {
      if (document.hidden) {
        setRunning(false);
        setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);
  return {
    running,
    frame,
    error,
    paused,
    start: () => {
      setError('');
      setFrame(undefined);
      setPaused(false);
      setRunning(true);
    },
    pause: () => {
      setPaused(true);
      setRunning(false);
    },
    stop: () => {
      setRunning(false);
      setPaused(false);
      setFrame(undefined);
      setError('');
    },
    imageFailed: () => {
      setRunning(false);
      setFrame(undefined);
      setError('The captured frame could not be displayed. Start preview again.');
    },
  };
}
