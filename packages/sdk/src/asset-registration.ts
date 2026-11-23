import { createAssetRegistry } from './assets';
import type { RegisteredAsset } from './assets';
import type { AutoConfig } from './auto';
import { MAX_ASSET_ENTRIES, MAX_ASSET_REGISTRATIONS } from '../../protocol/src/asset-registration';

interface PackagerAsset {
  name?: string;
  type?: string;
  scales?: number[];
  width?: number;
  height?: number;
}

interface BundlerRegistry {
  registerAsset(asset: PackagerAsset): number;
  getAssetByID(id: number): PackagerAsset | undefined;
}

const RETRY_MS = 1000;

function registryOf(loaded: unknown): BundlerRegistry | undefined {
  const module = loaded as { AssetRegistry?: unknown; default?: unknown } | null;
  const candidate = (module?.AssetRegistry ?? module?.default ?? module) as BundlerRegistry | null;
  return candidate &&
    typeof candidate.registerAsset === 'function' &&
    typeof candidate.getAssetByID === 'function'
    ? candidate
    : undefined;
}

function describe(id: number, asset: PackagerAsset | undefined): RegisteredAsset | undefined {
  if (!asset || !asset.name || !asset.type) return undefined;
  return {
    id: String(id),
    name: asset.name,
    type: asset.type,
    scales: asset.scales && asset.scales.length ? asset.scales : [1],
    ...(asset.width === undefined ? {} : { width: asset.width }),
    ...(asset.height === undefined ? {} : { height: asset.height }),
  };
}

// Reports the images the bundler has registered (those already loaded and those registered
// later) to BKB as asset metadata, on a connection named "<app> Assets".
export function startAssetRegistration(config: AutoConfig, load: () => unknown): boolean {
  try {
    const registry = registryOf(load());
    if (!registry) return false;
    const connection = createAssetRegistry({
      ...config,
      enabled: true,
      app: { ...config.app, name: (config.app.name ?? config.app.id) + ' Assets' },
    });
    const queue: RegisteredAsset[] = [];
    let seen = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const enqueue = (id: number, asset: PackagerAsset | undefined): void => {
      const entry = describe(id, asset);
      if (entry && seen < MAX_ASSET_ENTRIES) {
        seen++;
        queue.push(entry);
      }
    };
    const flush = (): void => {
      timer = undefined;
      if (!queue.length) return;
      const batch = queue.slice(0, MAX_ASSET_REGISTRATIONS);
      if (connection.register(batch)) queue.splice(0, batch.length);
      if (queue.length) timer = setTimeout(flush, RETRY_MS);
    };
    const schedule = (): void => {
      if (timer === undefined) timer = setTimeout(flush, 0);
    };
    for (let id = 1; id <= MAX_ASSET_ENTRIES; id++) {
      const asset = registry.getAssetByID(id);
      if (!asset) break;
      enqueue(id, asset);
    }
    const original = registry.registerAsset.bind(registry);
    registry.registerAsset = (asset) => {
      const id = original(asset);
      enqueue(id, asset);
      schedule();
      return id;
    };
    schedule();
    return true;
  } catch {
    return false;
  }
}
