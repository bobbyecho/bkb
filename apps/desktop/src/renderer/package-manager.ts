export const PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn'] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

const STORAGE_KEY = 'bkb.package-manager';

export function installCommand(manager: PackageManager, packageName: string): string {
  if (manager === 'npm') return 'npm install -D ' + packageName;
  return manager + ' add -D ' + packageName;
}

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
