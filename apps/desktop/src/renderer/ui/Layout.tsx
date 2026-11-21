import type { ComponentPropsWithRef, ReactNode } from 'react';

export function ActionGroup({
  className = '',
  ...props
}: ComponentPropsWithRef<'div'>): React.JSX.Element {
  return <div {...props} className={`ui-actions ${className}`} />;
}

export function Stack({
  className = '',
  ...props
}: ComponentPropsWithRef<'div'>): React.JSX.Element {
  return <div {...props} className={`ui-stack ${className}`} />;
}

export function PanelSection({
  className = '',
  ...props
}: ComponentPropsWithRef<'section'>): React.JSX.Element {
  return <section {...props} className={`ui-section ${className}`} />;
}

export function PanelHeader({
  className = '',
  ...props
}: ComponentPropsWithRef<'header'>): React.JSX.Element {
  return <header {...props} className={`ui-panel-header ${className}`} />;
}

export function FieldGrid({
  className = '',
  ...props
}: ComponentPropsWithRef<'div'>): React.JSX.Element {
  return <div {...props} className={`ui-field-grid ${className}`} />;
}
export function Disclosure({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <details className="ui-disclosure">
      <summary>{label}</summary>
      {children}
    </details>
  );
}
