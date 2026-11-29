import { createContext, useContext } from 'react';
import type { View } from './WorkspaceChrome';
import { Button } from './ui/Button';

// Lets tool views link to another destination without threading the shell's
// navigation callback through every component.
export const NavigationContext = createContext<(view: View) => void>(() => undefined);
// Opens Console with a search, for cross-links such as "Search logs for <file>".
export const ShowLogsContext = createContext<(query: string) => void>(() => undefined);

export function SetupLink(): React.JSX.Element {
  const navigate = useContext(NavigationContext);
  return (
    <Button variant="info" onClick={() => navigate('project')}>
      Project overview
    </Button>
  );
}
