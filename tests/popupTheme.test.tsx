import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadTheme, saveTheme } from '../src/core/theme';
import { Popup } from '../src/entrypoints/popup/Popup';

/**
 * Light and dark on the extension's own pages.
 *
 * 1.4.1 said the choice reaches the library, the popup and the welcome page.
 * Two of those three were not true: the popup read a key nothing ever wrote,
 * so it followed the system whatever you had chosen, and the welcome page did
 * not read it at all. The popup is where it gets set now, and these are the
 * tests that keep that claim honest.
 */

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

let host: HTMLElement | undefined;

beforeEach(() => {
  localStorage.clear();
  systemSays(false);
});

afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = undefined;
  document.documentElement.removeAttribute('data-theme');
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function drawPopup(): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.append(host);
  render(<Popup />, host);
  await vi.waitFor(() => expect(host!.querySelector('.pop-theme')).not.toBeNull());
  return host;
}

const theSwitch = (where: HTMLElement) => where.querySelector<HTMLButtonElement>('.pop-theme')!;

describe('the switch in the popup', () => {
  it('is there, and says which way it would go', async () => {
    const popup = await drawPopup();
    expect(theSwitch(popup).getAttribute('aria-label')).toBe('Switch to dark');
  });

  it('writes the choice where the extension pages read it', async () => {
    // The defect: the popup applied a key nothing in the extension ever set,
    // so choosing dark anywhere did nothing to Kona's own rooms.
    const popup = await drawPopup();
    theSwitch(popup).click();

    await vi.waitFor(async () => expect(await loadTheme()).toBe('dark'));
    await vi.waitFor(() =>
      expect(theSwitch(popup).getAttribute('aria-label')).toBe('Switch to light'),
    );
  });

  it('comes back to light in one more click', async () => {
    const popup = await drawPopup();
    theSwitch(popup).click();
    await vi.waitFor(async () => expect(await loadTheme()).toBe('dark'));

    theSwitch(popup).click();
    await vi.waitFor(async () => expect(await loadTheme()).toBe('light'));
  });

  it('shows the choice that was already stored', async () => {
    await saveTheme('dark');
    const popup = await drawPopup();
    await vi.waitFor(() =>
      expect(theSwitch(popup).getAttribute('aria-label')).toBe('Switch to light'),
    );
  });

  it('leaves a dark system rather than agreeing with it', async () => {
    // Match the system is still the stored choice on a fresh install, so one
    // click on a dark phone has to mean light. Flipping the stored word would
    // have meant dark, which is a click that changes nothing.
    systemSays(true);
    const popup = await drawPopup();
    expect(theSwitch(popup).getAttribute('aria-label')).toBe('Switch to light');

    theSwitch(popup).click();
    await vi.waitFor(async () => expect(await loadTheme()).toBe('light'));
  });
});
