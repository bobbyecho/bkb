export function resolveExpoEntry(resolveModule: (id: string) => string, main: string): string {
  try {
    return resolveModule(main.startsWith('.') ? main : './' + main);
  } catch (error) {
    if (main.startsWith('.')) throw error;
    return resolveModule(main);
  }
}
