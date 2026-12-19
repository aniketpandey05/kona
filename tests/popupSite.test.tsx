import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Popup } from '../src/entrypoints/popup/Popup';
import { browser } from './support/imports-mock';

/**
 * The switch for this site, and what it says after you have answered the
 * browser's question.
 *
 * It is the permission itself, so what it shows has to be what the browser
 * has, whatever was pressed. *Deny* left it on, over a site Kona could not
 * read, and somebody who had pressed that by reflex was told it was working.
 */
const PAGE = 'https://chatgpt.com/*';

let host: HTMLElement | undefined;
let granted: string[] = [];

beforeEach(() => {
  localStorage.clear();
  granted = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (message: { type: string }) =>
    message.type === 'list-sites' ? [...granted] : null) as never);
});

afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function show(url: string) {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 1, url, active: true }] as never);
  host = document.createElement('div');
  document.body.append(host);
  render(<Popup />, host);
  await vi.waitFor(() => expect(host!.querySelector('.pop-pause')).not.toBeNull());
  return host.querySelector('.pop-toggle strong')?.textContent;
}

async function draw() {
  host = document.createElement('div');
  document.body.append(host);
  render(<Popup />, host);
  await vi.waitFor(() => expect(host!.querySelector('.pop-toggle strong')).not.toBeNull());
  return host.querySelector<HTMLInputElement>('.pop-toggle input')!;
}

/** The browser's question, answered. */
const answer = (yes: boolean) =>
  vi.spyOn(browser.permissions, 'request').mockImplementation(async () => {
    if (yes) granted = [PAGE];
    return yes;
  });

const asks = () => /your browser will ask you/i.test(host!.textContent ?? '');

describe('the switch for this site', () => {
  it('comes on, and stops promising a question, once the answer is yes', async () => {
    answer(true);
    const toggle = await draw();
    expect(asks()).toBe(true);
    toggle.click();
    await vi.waitFor(() => expect(asks()).toBe(false));
    expect(toggle.checked).toBe(true);
  });

  it('goes back to off when the answer is no', async () => {
    const asked = answer(false);
    const toggle = await draw();
    toggle.click();
    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    await vi.waitFor(() => expect(toggle.checked).toBe(false));
    expect(asks()).toBe(true);
  });

  it('believes the browser even when the question could not be asked', async () => {
    vi.spyOn(browser.permissions, 'request').mockRejectedValue(new Error('not now'));
    const toggle = await draw();
    toggle.click();
    await vi.waitFor(() => expect(toggle.checked).toBe(false));
  });

  it('says what is kept and where, before you allow anything', async () => {
    await draw();
    expect(host!.textContent).toMatch(/stays in this browser/i);
    expect(host!.textContent).toMatch(/address and title/i);
  });
});

describe('what it says about the page you are on', () => {
  it('offers no switch on a store, where no extension may run', async () => {
    expect(await show('https://chromewebstore.google.com/detail/something')).toBeUndefined();
    expect(host!.textContent).toMatch(/can't run on this page/i);
  });

  it('says how to keep something from a PDF, beside the switch', async () => {
    expect(await show('https://example.org/papers/motility.PDF')).toBe('example.org');
    expect(host!.textContent).toMatch(/right-click it and choose Highlight with Kona/);
  });

  it('is on where the browser allows every site, and offers no switch it cannot keep', async () => {
    granted = ['*://*/*'];
    expect(await show('https://example.org/post')).toBeUndefined();
    expect(host!.textContent).toMatch(/Kona is allowed on example\.org/);
    expect(asks()).toBe(false);
  });
});
