import { useLayoutEffect, useRef, useState } from 'react';
import type { UIEvent, MouseEvent } from 'react';
import { inspectionMemory, clampPaneRatio } from './inspection-memory';

export function useInspectionLayout(scope: string, selectedId: string, listReady: boolean) {
  const memory = useRef(inspectionMemory(scope)).current;
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const [ratio, setRatio] = useState(memory.ratio);
  const hadDetail = useRef(false);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = (): void => setWide(element.getBoundingClientRect().width >= 900);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const scroller =
      list.current?.querySelector<HTMLElement>('[data-inspection-scroll]') ?? list.current;
    if (scroller && listReady) scroller.scrollTop = memory.listTop;
    let frame = 0;
    if (!selectedId && hadDetail.current)
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          const row = Array.from(
            list.current?.querySelectorAll<HTMLElement>('[data-inspection-key]') ?? [],
          ).find((row) => row.dataset.inspectionKey === memory.focusKey);
          (row ?? list.current)?.focus({ preventScroll: true });
        });
      });
    if (selectedId && !wide) detail.current?.querySelector('button')?.focus();
    hadDetail.current = !!selectedId;
    return () => cancelAnimationFrame(frame);
  }, [!!selectedId, wide, memory, listReady]);
  useLayoutEffect(() => {
    if (detail.current)
      detail.current.scrollTop = memory.detailId === selectedId ? memory.detailTop : 0;
    if (memory.detailId !== selectedId) {
      memory.detailId = selectedId;
      memory.detailTop = 0;
    }
  }, [selectedId, memory]);
  const resize = (value: number): void => {
    memory.ratio = clampPaneRatio(value);
    setRatio(memory.ratio);
  };
  const rememberScroll = (event: UIEvent<HTMLDivElement>): void => {
    if (!(event.target instanceof HTMLElement) || list.current?.hidden || !listReady) return;
    if (event.target === list.current || event.target.hasAttribute('data-inspection-scroll'))
      memory.listTop = event.target.scrollTop;
  };
  const rememberFocus = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target instanceof Element)
      memory.focusKey =
        event.target.closest<HTMLElement>('[data-inspection-key]')?.dataset.inspectionKey ??
        memory.focusKey;
  };
  return {
    root,
    list,
    detail,
    wide,
    ratio,
    resize,
    rememberScroll,
    rememberFocus,
    rememberDetail: () => {
      memory.detailTop = detail.current?.scrollTop ?? 0;
    },
  };
}
