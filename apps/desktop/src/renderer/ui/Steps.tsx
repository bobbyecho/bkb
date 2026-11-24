import type { ReactNode } from 'react';

// Numbered-by-position steps joined by a line, for set-up instructions.
export function Steps({ children }: { children: ReactNode }): React.JSX.Element {
  return <ol className="ui-steps">{children}</ol>;
}

export function Step({
  title,
  state = 'todo',
  aside,
  children,
}: {
  title: string;
  state?: 'todo' | 'waiting';
  // Short text on the title's right, such as "Waiting for app".
  aside?: ReactNode;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <li className="ui-step" data-state={state}>
      <span className="ui-step__dot" aria-hidden="true" />
      <div className="ui-step__head">
        <h2>{title}</h2>
        {aside && <span className="ui-step__aside">{aside}</span>}
      </div>
      {children && <div className="ui-step__body">{children}</div>}
    </li>
  );
}
