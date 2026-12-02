import type { Theme } from '../../src/core/theme';

/**
 * The same three-way choice the extension's library offers, stored the same
 * way the app stores everything else, on this device. The extension keeps its
 * preference in extension storage, which a web app cannot read, so the two
 * are set independently.
 */
const KEY = 'kona:theme';

export function loadTheme(): Theme {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    // Private browsing can refuse storage outright; following the phone is a
    // perfectly good answer when we cannot remember a choice.
    return 'system';
  }
}

export function saveTheme(theme: Theme): void {
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Not remembering it is survivable; failing to change it would not be.
  }
}

/** Stamp the choice on <html> for the stylesheet to pick up. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;
}

/**
 * What is actually on screen, which is not the same as what was chosen.
 *
 * `system` is a choice to follow something else, so to offer a one-click
 * switch the button has to know what that something else currently says.
 */
export function effectiveTheme(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    // No matchMedia is no preference, and light is what the stylesheet does
    // without one.
    return 'light';
  }
}

/** Watch the system preference, for while the choice is to follow it. */
export function watchSystemTheme(onChange: () => void): () => void {
  try {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  } catch {
    return () => undefined;
  }
}

/**
 * What one click should choose, given what is currently on screen.
 *
 * Flipping the stored choice would be wrong whenever the choice is `system`:
 * on a dark phone, `system` → `dark` is a click that changes nothing. The
 * switch is about what you are looking at, so it reads
 * what is showing and names the opposite of that.
 */
export function flipTheme(theme: Theme): 'light' | 'dark' {
  return effectiveTheme(theme) === 'dark' ? 'light' : 'dark';
}
