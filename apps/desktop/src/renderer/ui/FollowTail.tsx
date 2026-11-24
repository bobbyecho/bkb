import { useEffect, useLayoutEffect, useRef } from 'react';

// Keeps the end of a list in view while rows are added, like the Console. Scrolling up away
// from the end pauses it; scrolling back to the end resumes it. Place it after the rows, inside
// the pane's scrolling list.
export function FollowTail({
  count,
  active = true,
}: {
  count: number;
  active?: boolean;
}): React.JSX.Element {
  const end = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const scroller = (): HTMLElement | null | undefined =>
    end.current?.closest<HTMLElement>('.ui-inspection-list');
  useEffect(() => {
    const element = scroller();
    if (!element) return;
    const track = (): void => {
      stuck.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
    };
    element.addEventListener('scroll', track, { passive: true });
    return () => element.removeEventListener('scroll', track);
  }, []);
  useLayoutEffect(() => {
    const element = scroller();
    if (active && stuck.current && element) element.scrollTop = element.scrollHeight;
  }, [count, active]);
  return <div ref={end} aria-hidden="true" />;
}
