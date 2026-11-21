import type { ComponentPropsWithRef } from 'react';

export function Field({
  className = '',
  ...props
}: ComponentPropsWithRef<'label'>): React.JSX.Element {
  return <label {...props} className={`ui-field ${className}`} />;
}

export function TextField({
  className = '',
  monospace = false,
  ...props
}: ComponentPropsWithRef<'input'> & { monospace?: boolean }): React.JSX.Element {
  return (
    <input
      {...props}
      className={`ui-control ui-input ${monospace ? 'ui-input--code' : ''} ${className}`}
    />
  );
}

export function SelectField({
  className = '',
  ...props
}: ComponentPropsWithRef<'select'>): React.JSX.Element {
  const menu = !props.multiple && (!props.size || props.size <= 1);
  return (
    <span className={`ui-select-shell ${menu ? 'ui-select-shell--menu' : ''}`}>
      <select {...props} className={`ui-control ui-select ${className}`} />
      {menu && (
        <svg
          className="ui-select-chevron"
          width="16"
          height="16"
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="m4 6 4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}
