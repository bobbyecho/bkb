import { useEffect, useState } from 'react';
import type { ExplorerEntry, ExplorerSummary } from '@bkb/protocol/asset-explorer';
import { operationError } from './use-agent';

export interface ExplorerPresentation {
  search: string;
  kind: string;
  size: string;
  order: string;
  offset: number;
  selectedId: string;
}

export function useExplorerEntries(workspaceId: string, inventory: ExplorerSummary) {
  const [entries, setEntries] = useState<ExplorerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const load = async (): Promise<void> => {
      setEntries([]);
      setLoading(true);
      setError('');
      if (inventory.status !== 'ready') {
        setLoading(false);
        return;
      }
      let offset = 0;
      const retained: ExplorerEntry[] = [];
      try {
        while (current) {
          const result = await window.bkb.assetExplorer.request({
            operation: 'page',
            workspaceId,
            inventoryId: inventory.id,
            generation: inventory.generation,
            offset,
          });
          if (!current) return;
          if (!result.page) throw new Error('Inventory returned no asset page.');
          retained.push(...result.page.entries);
          if (result.page.nextOffset === undefined) break;
          if (result.page.nextOffset <= offset || retained.length > 1000)
            throw new Error('Inventory pagination exceeded its bound.');
          offset = result.page.nextOffset;
        }
        if (current) setEntries(retained);
      } catch (error) {
        if (current) setError(operationError(error));
      } finally {
        if (current) setLoading(false);
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [workspaceId, inventory.id, inventory.generation, inventory.status]);
  return { entries, loading, error };
}
