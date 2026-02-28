const STORAGE_KEY = 'kanban-theme';

export type Theme = 'light' | 'dark' | 'system';

function getStored(): Theme {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* ignore */
  }
  return 'system';
}

function prefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyToDocument(dark: boolean) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (dark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function getTheme(): Theme {
  return getStored();
}

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* ignore */
  }
  applyTheme();
}

export function applyTheme(): void {
  const theme = getStored();
  const dark =
    theme === 'dark' ? true : theme === 'light' ? false : prefersDark();
  applyToDocument(dark);
}

/** Call once on app load; applies saved theme and listens for system changes when theme is system. */
export function initTheme(): void {
  applyTheme();
  if (typeof window === 'undefined') return;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = () => {
    if (getStored() === 'system') applyTheme();
  };
  mq.addEventListener('change', listener);
  // Allow cleanup if needed (e.g. in tests)
  return void 0;
}
