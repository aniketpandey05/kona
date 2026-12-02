/**
 * The one-click light/dark switch, which both surfaces share.
 *
 * It used to take two clicks in the library: open Settings, then pick a chip.
 * The switch in the header, and the one in the popup, are the whole of it
 * now. The case worth protecting is the one a naive toggle gets wrong, which
 * is `system`.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';

import { effectiveTheme, flipTheme } from '../src/core/showing';

/** Pretend the device prefers dark, or does not. */
function systemSays(dark: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: query.includes('dark') ? dark : false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what is on screen', () => {
  it('is the choice itself when a choice was made', () => {
    systemSays(true);
    expect(effectiveTheme('light')).toBe('light');
    expect(effectiveTheme('dark')).toBe('dark');
  });

  it('follows the device when the choice is to follow it', () => {
    systemSays(true);
    expect(effectiveTheme('system')).toBe('dark');
    systemSays(false);
    expect(effectiveTheme('system')).toBe('light');
  });

  it('is light where there is no matchMedia to ask', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(effectiveTheme('system')).toBe('light');
  });
});

describe('one click', () => {
  it('swaps a choice that was made', () => {
    systemSays(false);
    expect(flipTheme('dark')).toBe('light');
    expect(flipTheme('light')).toBe('dark');
  });

  it('leaves the system behind rather than agreeing with it', () => {
    // The bug this exists to stop: flipping the stored word would turn
    // `system` into `dark` on a dark phone, so the click does nothing.
    systemSays(true);
    expect(flipTheme('system')).toBe('light');
  });

  it('and on a light phone goes dark', () => {
    systemSays(false);
    expect(flipTheme('system')).toBe('dark');
  });
});
