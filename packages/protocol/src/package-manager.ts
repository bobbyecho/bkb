export const PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn'] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

// Shared by the desktop's plugin set-up page and `bkb init`; keep it free of Node-only APIs.
// `packageName` may name several packages separated by spaces. `dev` is false for packages the
// app keeps under `dependencies`, so an update does not move them.
export function installCommand(
  manager: PackageManager,
  packageName: string,
  dev: boolean = true,
): string {
  const flag = dev ? ' -D' : '';
  if (manager === 'npm') return 'npm install' + flag + ' ' + packageName;
  return manager + ' add' + flag + ' ' + packageName;
}
