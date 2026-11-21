import { useEffect } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

export function readThemePreference(): ThemePreference {
  const saved = localStorage.getItem('bkb.theme');
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

export function applyTheme(preference: ThemePreference): void {
  const isDark =
    preference === 'dark' ||
    (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
}

export function useSystemTheme(): void {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const refresh = (): void => applyTheme(readThemePreference());
    refresh();
    media.addEventListener('change', refresh);
    return () => media.removeEventListener('change', refresh);
  }, []);
}
