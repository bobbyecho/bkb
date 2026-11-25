export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  title?: string;
  disabled?: boolean;
  // `accent` fills the chosen segment with the accent colour instead of the neutral fill.
  tone?: 'neutral' | 'accent';
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  size = 'compact',
}: {
  label: string;
  value: T;
  options: Array<SegmentOption<T>>;
  onChange: (value: T) => void;
  // `default` matches the 36px toolbar controls beside it; `compact` the 32px buttons.
  size?: 'compact' | 'default';
}): React.JSX.Element {
  return (
    <div className={`ui-segmented ui-segmented--${size}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="ui-segmented__option"
          aria-pressed={option.value === value}
          data-tone={option.tone ?? 'neutral'}
          disabled={option.disabled}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
