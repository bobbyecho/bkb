import { useState } from 'react';
import type { AssetGenerate } from '@bkb/protocol/assets-workbench';
import { operationError } from './use-agent';

export type GenerationOptions = Omit<AssetGenerate, 'workspaceId'>;
export function useAssetGeneration(workspaceId: string) {
  const [options, setOptions] = useState<GenerationOptions>({
    node: '',
    entry: 'index.js',
    platform: 'android',
    dev: false,
  });
  const [preview, setPreview] = useState<{ fingerprint: string; text: string }>();
  const [error, setError] = useState('');
  const input = { workspaceId, ...options };
  const matchingPreview = preview?.fingerprint === JSON.stringify(input) ? preview.text : undefined;
  function configure(change: Partial<GenerationOptions>): void {
    setOptions((previous) => ({ ...previous, ...change }));
    setPreview(undefined);
    setError('');
  }
  async function inspect(): Promise<void> {
    setError('');
    try {
      setPreview({
        fingerprint: JSON.stringify(input),
        text: await window.bkb.assets.preview(input),
      });
    } catch (error) {
      setError(operationError(error));
    }
  }
  async function chooseNode(): Promise<void> {
    try {
      const path = await window.bkb.assets.chooseNode();
      if (path) configure({ node: path });
    } catch (error) {
      setError(operationError(error));
    }
  }
  return { input, configure, inspect, chooseNode, matchingPreview, error };
}
