// Keys written the way a keyboard shows them: one raised cap per key (⌘ ⇧ Enter).
export function Keycaps({ keys, label }: { keys: string[]; label?: string }): React.JSX.Element {
  return (
    <span className="ui-keycaps" role="img" aria-label={label ?? keys.join(' ')}>
      {keys.map((key, index) => (
        <kbd key={index} className="ui-keycap" aria-hidden="true">
          {key}
        </kbd>
      ))}
    </span>
  );
}
