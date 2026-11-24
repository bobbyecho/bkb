import { StatusNote } from './ui/StatusNote';
import { droppedMessage } from './plugin-drops';

// Says so when the app lost events of this tool before they were sent: the list is incomplete.
export function DroppedNote({
  count,
  what,
}: {
  count: number;
  what: string;
}): React.JSX.Element | null {
  if (!count) return null;
  return <StatusNote role="status">{droppedMessage(count, what)}</StatusNote>;
}
