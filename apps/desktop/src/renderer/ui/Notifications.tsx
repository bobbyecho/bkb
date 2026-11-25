import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { IconButton } from './Button';
import { Icon } from './Icon';

export type NotificationTone = 'success' | 'error' | 'info';
type Notify = (message: string, tone?: NotificationTone) => void;
interface Notification {
  id: number;
  tone: NotificationTone;
  message: string;
}

const NOTIFICATION_MS = 4000;
const MAX_NOTIFICATIONS = 5;

const NotifyContext = createContext<Notify>(() => undefined);
const ListContext = createContext<{ items: Notification[]; dismiss: (id: number) => void }>({
  items: [],
  dismiss: () => undefined,
});

// The one place BKB reports the result of an action outside the device panel ("Copied …", or
// why it failed). Each notification closes by itself after four seconds; newer ones stack above.
export function useNotify(): Notify {
  return useContext(NotifyContext);
}

export function NotificationsProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [items, setItems] = useState<Notification[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const next = useRef(0);
  const dismiss = useCallback((id: number): void => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);
  const notify = useCallback<Notify>(
    (message, tone = 'success') => {
      const id = ++next.current;
      setItems((current) => [...current, { id, tone, message }].slice(-MAX_NOTIFICATIONS));
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), NOTIFICATION_MS),
      );
    },
    [dismiss],
  );
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);
  const list = useMemo(() => ({ items, dismiss }), [items, dismiss]);
  return (
    <NotifyContext.Provider value={notify}>
      <ListContext.Provider value={list}>{children}</ListContext.Provider>
    </NotifyContext.Provider>
  );
}

// Placed in the bottom right of the area it should cover (the workbench, not the device panel).
export function NotificationStack(): React.JSX.Element {
  const { items, dismiss } = useContext(ListContext);
  return (
    <div className="ui-notifications" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`ui-notification ui-notification--${item.tone}`}>
          <span className="ui-notification__icon" aria-hidden="true">
            <Icon name={item.tone === 'success' ? 'check' : 'info'} />
          </span>
          <p>{item.message}</p>
          <IconButton
            label="Dismiss notification"
            variant="ghost"
            size="compact"
            onClick={() => dismiss(item.id)}
          >
            <Icon name="close" />
          </IconButton>
        </div>
      ))}
    </div>
  );
}
