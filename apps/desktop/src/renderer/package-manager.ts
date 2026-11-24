import { PACKAGE_MANAGERS } from '@bkb/protocol';
import type { PackageManager } from '@bkb/protocol';

const STORAGE_KEY = 'bkb.package-manager';

// The choice is a convenience: if storage is blocked or holds something unexpected, pnpm.
export function rememberedManager(): PackageManager {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return PACKAGE_MANAGERS.find((manager) => manager === stored) ?? 'pnpm';
  } catch {
    return 'pnpm';
  }
}

export function remember(manager: PackageManager): void {
  try {
    localStorage.setItem(STORAGE_KEY, manager);
  } catch {
    // Not remembered; the page still works.
  }
}
