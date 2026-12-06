import type { View } from './WorkspaceChrome';

// The BKB plugins that have a tool in the sidebar: what each one reports to BKB, its package,
// and what its setup page says. The sidebar marker, the setup page and the tool all read this.
export interface PluginEntry {
  view: Extract<View, 'renders' | 'zustand' | 'react-query' | 'sqlite'>;
  capability: 'reRenders' | 'stateStores' | 'queryCache' | 'sqlite';
  label: string;
  packageName: string;
  summary: string;
}

export const pluginEntries: PluginEntry[] = [
  {
    view: 'renders',
    capability: 'reRenders',
    label: 'Re-renders',
    packageName: '@bkbdev/plugin-renders',
    summary:
      'Counts committed renders per component, with the changes that caused them. Tracking starts here, never on its own.',
  },
  {
    view: 'zustand',
    capability: 'stateStores',
    label: 'Zustand',
    packageName: '@bkbdev/plugin-zustand',
    summary:
      'Shows every Zustand store update with the action that made it and the values that changed. Your stores need no changes.',
  },
  {
    view: 'react-query',
    capability: 'queryCache',
    label: 'React Query',
    packageName: '@bkbdev/plugin-react-query',
    summary:
      'Shows the query cache as it is now and a timeline of fetches, invalidations and mutations, and lets you refetch or invalidate a query. Your query client needs no changes.',
  },
  {
    view: 'sqlite',
    capability: 'sqlite',
    label: 'SQLite',
    packageName: '@bkbdev/plugin-sqlite',
    summary:
      'Shows the tables and rows of your SQLite databases and every statement the app runs, and updates both as the app writes. Works with expo-sqlite, op-sqlite and react-native-sqlite-storage; your database code needs no changes.',
  },
];

export function pluginEntryFor(view: View): PluginEntry | undefined {
  return pluginEntries.find((entry) => entry.view === view);
}
