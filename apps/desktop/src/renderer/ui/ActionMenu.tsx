import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { Button, IconButton } from './Button';
import type { ButtonProps } from './Button';
import { Icon } from './Icon';

export interface ActionMenuItem {
  id: string;
  label: string;
  description?: string;
  danger?: boolean;
  disabled?: boolean;
  // Why the item is unavailable; shown as its description and tooltip while it is disabled.
  disabledReason?: string;
  // A separator is drawn above the item (Forget goes last, after one).
  separated?: boolean;
  onSelect: () => void;
}

// Closes any open popover menu on a press outside it. The native light dismiss misses clicks on
// the live device screen (it captures the pointer) and on the window's drag area.
function useOutsidePressClose(
  menu: React.RefObject<HTMLDivElement | null>,
  triggerId: string,
): void {
  useEffect(() => {
    const close = (event: PointerEvent): void => {
      const element = menu.current;
      if (!element?.matches(':popover-open')) return;
      const target = event.target instanceof Element ? event.target : null;
      // The menu button toggles the menu itself.
      if (target && (element.contains(target) || target.closest(`[popovertarget="${triggerId}"]`)))
        return;
      element.hidePopover();
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [menu, triggerId]);
}

function enabledItems(menu: HTMLElement): HTMLButtonElement[] {
  return [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
}

// Opening puts focus on the first available item; Up, Down, Home and End move between items.
// Escape and the native light dismiss close the popover and return focus to the menu button.
function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
  const items = enabledItems(event.currentTarget);
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  const last = items.length - 1;
  const next = {
    ArrowDown: current >= last ? 0 : current + 1,
    ArrowUp: current <= 0 ? last : current - 1,
    Home: 0,
    End: last,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  items[next]?.focus();
}

function MenuItem({
  item,
  hide,
}: {
  item: ActionMenuItem;
  hide: (element: HTMLElement) => void;
}): React.JSX.Element {
  const description = item.disabled ? (item.disabledReason ?? item.description) : item.description;
  return (
    <>
      {item.separated && <hr className="ui-action-menu__separator" />}
      <Button
        variant="ghost"
        role="menuitem"
        className={`ui-action-menu__item${item.danger ? ' ui-action-menu__item--danger' : ''}`}
        disabled={item.disabled}
        title={item.disabled ? item.disabledReason : undefined}
        onClick={(event) => {
          hide(event.currentTarget);
          item.onSelect();
        }}
      >
        <strong>{item.label}</strong>
        {description && <span>{description}</span>}
      </Button>
    </>
  );
}

// A button that opens a small popover menu below it. Items are real buttons with
// `role="menuitem"`; unavailable ones stay visible, disabled, with the reason. With `text` the
// trigger names the menu and ends in a chevron ("Actions ▾"); without it the trigger is an icon,
// which only suits a menu whose purpose the surrounding screen already makes clear.
export function ActionMenu({
  label,
  items,
  variant = 'secondary',
  popoverClassName = '',
  text,
  icon = 'more',
}: {
  label: string;
  items: ActionMenuItem[];
  variant?: ButtonProps['variant'];
  popoverClassName?: string;
  text?: string;
  // The trigger's glyph: the three dots by default, or one that names what the menu holds.
  icon?: 'more' | 'wrench';
}): React.JSX.Element {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  useOutsidePressClose(menu, id);
  return (
    <>
      {text ? (
        <Button
          variant={variant}
          size="compact"
          popoverTarget={id}
          aria-haspopup="menu"
          aria-label={label}
        >
          {text}
          <Icon name="chevron-down" size={16} />
        </Button>
      ) : (
        <IconButton
          label={label}
          variant={variant}
          size="compact"
          className="ui-action-menu__trigger"
          popoverTarget={id}
          aria-haspopup="menu"
        >
          <Icon name={icon} size={icon === 'wrench' ? 16 : 20} />
        </IconButton>
      )}
      <div
        ref={menu}
        id={id}
        className={`ui-popover ui-action-menu ${popoverClassName}`}
        popover="auto"
        role="menu"
        aria-label={label}
        onKeyDown={moveFocus}
        onToggle={(event) => {
          if (event.newState === 'open') enabledItems(event.currentTarget)[0]?.focus();
        }}
      >
        {items.map((item) => (
          <MenuItem
            key={item.id}
            item={item}
            hide={(element) => element.closest<HTMLElement>('[popover]')?.hidePopover()}
          />
        ))}
      </div>
    </>
  );
}
