import type { Theme } from './theme';

/**
 * What is on screen, as against what was chosen.
 *
 * Kept apart from `theme.ts` because that one reaches for extension storage
 * and this one is arithmetic over `matchMedia`. The web library has no
 * extension storage to reach for and needs this half, so the half it needs
 * cannot sit in the same file as the half it cannot have.
 */

/**
 * The choice resolved against the device.
 *
 * `system` is a choice to follow something else, so anything that has to
 * *show* the current state, rather than record it, has to ask what that
 * something else currently says.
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

/**
 * What one click should choose, given what is currently on screen.
 *
 * Flipping the stored choice would be wrong whenever the choice is `system`:
 * on a dark phone, `system` to `dark` is a click that changes nothing. The
 * switch is about what you are looking at, so it names the opposite of what
 * is showing.
 */
export function flipTheme(theme: Theme): 'light' | 'dark' {
  return effectiveTheme(theme) === 'dark' ? 'light' : 'dark';
}

/**
 * Watch the device's preference, for while the choice is to follow it.
 *
 * A switch that shows what is on screen has to keep telling the truth about a
 * thing it does not control.
 */
export function watchSystemTheme(onChange: () => void): () => void {
  try {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  } catch {
    return () => undefined;
  }
}
