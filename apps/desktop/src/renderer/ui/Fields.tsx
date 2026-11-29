import type { ComponentPropsWithRef } from 'react';

export function Field({
  className = '',
  inline = false,
  ...props
}: ComponentPropsWithRef<'label'> & { inline?: boolean }): React.JSX.Element {
  return (
    <label {...props} className={`ui-field ${inline ? 'ui-field--inline' : ''} ${className}`} />
  );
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

export function TextArea({
  className = '',
  monospace = false,
  ...props
}: ComponentPropsWithRef<'textarea'> & { monospace?: boolean }): React.JSX.Element {
  return (
    <textarea
      {...props}
      className={`ui-control ui-textarea ${monospace ? 'ui-input--code' : ''} ${className}`}
    />
  );
}

export function SelectField({
  className = '',
  compact = false,
  ...props
}: ComponentPropsWithRef<'select'> & { compact?: boolean }): React.JSX.Element {
  const menu = !props.multiple && (!props.size || props.size <= 1);
  return (
    <span className={`ui-select-shell ${menu ? 'ui-select-shell--menu' : ''}`}>
      <select
        {...props}
        className={`ui-control ui-select ${compact ? 'ui-control--compact' : ''} ${className}`}
      />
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

export function CheckboxField({
  children,
  ...props
}: Omit<ComponentPropsWithRef<'input'>, 'type' | 'className'>): React.JSX.Element {
  return (
    <Field inline>
      <input {...props} type="checkbox" className="ui-checkbox" />
      {children}
    </Field>
  );
}
