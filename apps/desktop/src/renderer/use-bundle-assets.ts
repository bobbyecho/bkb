import { useEffect, useState } from 'react';
import type { ExplorerSummary } from '@bkb/protocol/asset-explorer';
import { operationError } from './use-agent';

export interface BundleAssetContext {
  workspaceId: string;
  endpoint: string;
  entry: string;
  platform: 'android' | 'ios';
}
export async function loadBundleInventory(
  context: BundleAssetContext,
  refresh: boolean,
): Promise<ExplorerSummary> {
  const { inventories } = await window.bkb.assetExplorer.request({
    operation: 'state',
    workspaceId: context.workspaceId,
  });
  const existing = [...inventories]
    .reverse()
    .find(
      (inventory) =>
        inventory.source === 'metro-graph' &&
        inventory.endpoint === context.endpoint &&
        inventory.entry === context.entry &&
        inventory.platform === context.platform,
    );
  if (existing && !refresh) return existing;
  const result = await window.bkb.assetExplorer.request({ operation: 'collect', ...context });
  const inventory = result.inventories.at(-1);
  if (!inventory) throw new Error('Asset discovery returned no inventory.');
  return inventory;
}
export function useBundleAssets(context: BundleAssetContext) {
  const [revision, setRevision] = useState(0);
  const [inventory, setInventory] = useState<ExplorerSummary>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    let working = false;
    let measurementRequested = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let inventoryId = '';
    setInventory(undefined);
    setError('');
    const poll = async (): Promise<void> => {
      if (!current || working) return;
      working = true;
      try {
        const state = await window.bkb.assetExplorer.request({
          operation: 'state',
          workspaceId: context.workspaceId,
        });
        if (!current) return;
        const selected = state.inventories.find((inventory) => inventory.id === inventoryId);
        if (!selected)
          throw new Error('These assets are no longer available. Refresh to discover them again.');
        setInventory(selected);
        if (selected.status === 'ready' && !selected.measurement && !measurementRequested) {
          measurementRequested = true;
          const result = await window.bkb.assetExplorer.request({
            operation: 'measure',
            workspaceId: context.workspaceId,
            inventoryId,
            generation: selected.generation,
          });
          if (current)
            setInventory(result.inventories.find((inventory) => inventory.id === inventoryId));
        }
      } catch (error) {
        if (current) {
          setInventory(undefined);
          setError(operationError(error));
        }
      } finally {
        working = false;
      }
    };
    void (async () => {
      try {
        const entry = context.entry || (await window.bkb.assetExplorer.entry(context.workspaceId));
        if (!current) return;
        const selected = await loadBundleInventory({ ...context, entry }, revision > 0);
        if (!current) return;
        inventoryId = selected.id;
        await poll();
        if (current)
          timer = setInterval(() => {
            void poll();
          }, 1000);
      } catch (error) {
        if (current) setError(operationError(error));
      }
    })();
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [context.workspaceId, context.endpoint, context.entry, context.platform, revision]);
  const busy = isDiscoveryBusy(inventory, error);
  return { inventory, error, busy, refresh: () => setRevision((value) => value + 1) };
}

function isDiscoveryBusy(inventory: ExplorerSummary | undefined, error: string): boolean {
  return (
    !error &&
    (!inventory ||
      inventory.status === 'loading' ||
      (inventory.status === 'ready' &&
        (!inventory.measurement || inventory.measurement.status === 'running')))
  );
}
