export const PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn'] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

// Shared by the desktop's plugin set-up page and `bkb init`; keep it free of Node-only APIs.
export function installCommand(manager: PackageManager, packageName: string): string {
  if (manager === 'npm') return 'npm install -D ' + packageName;
  return manager + ' add -D ' + packageName;
}
