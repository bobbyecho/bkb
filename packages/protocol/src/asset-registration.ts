export const MAX_ASSET_INVENTORIES = 16;
export const MAX_ASSET_ENTRIES = 1000;
export const MAX_ASSET_REGISTRATIONS = 20;
export const MAX_ASSET_INVENTORY_BYTES = 1024 * 1024;
export const MAX_ASSET_PAGE_ENTRIES = 50;
export const MAX_ASSET_PAGE_BYTES = 64000;

export interface RegisteredAsset {
  id: string;
  name: string;
  type: string;
  scales: number[];
  width?: number;
  height?: number;
}
