import type { Theme } from '../core/types';

let media: MediaQueryList | null = null;
let mediaListener: ((event: MediaQueryListEvent) => void) | null = null;

export function applyTheme(theme: Theme): void {
  const resolved = theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
}

export function initTheme(theme: Theme): void {
  if (media && mediaListener) media.removeEventListener('change', mediaListener);
  media = window.matchMedia('(prefers-color-scheme: dark)');
  mediaListener = () => {
    if (document.documentElement.dataset.themePreference === 'system') applyTheme('system');
  };
  document.documentElement.dataset.themePreference = theme;
  media.addEventListener('change', mediaListener);
  applyTheme(theme);
}

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.themePreference = theme;
  applyTheme(theme);
}
