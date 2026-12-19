import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installIndexedDB } from './support/idb';

/**
 * A share arriving, through the page that really receives it (1h).
 *
 * The words come in as the address. Left there they were kept a second time by
 * a reload, and went out again as the referrer of whatever loaded next.
 */
vi.setConfig({ testTimeout: 40_000 });

const until = (check: () => void) => vi.waitFor(check, { timeout: 9000, interval: 10 });
const page = () => document.body.textContent ?? '';

async function open(address: string) {
  history.replaceState(null, '', address);
  document.body.innerHTML = '<div id="app"></div>';
  vi.resetModules();
  await import('../app/src/main');
}

/** A browser whose storage will not open: private windows, and full disks. */
const noStorage = () =>
  Object.defineProperty(globalThis, 'indexedDB', {
    value: {
      open: () => {
        throw new DOMException('No', 'QuotaExceededError');
      },
    },
    configurable: true,
  });

beforeEach(() => {
  localStorage.clear();
  installIndexedDB();
});

afterEach(() => {
  const app = document.getElementById('app');
  if (app) render(null, app);
});

describe('something shared into Kona', () => {
  it('is kept once, and does not stay in the address', async () => {
    await open('/kona/app/?title=A%20page&text=The%20words&url=https%3A%2F%2Fexample.org%2Fa');
    expect(location.search).toBe('');
    expect(location.pathname).toBe('/kona/app/');
    await until(() => expect(page()).toContain('Kept.'));
    expect(page()).toContain('The words');
    const { loadAll } = await import('../app/src/storage');
    expect((await loadAll()).map((each) => each.snapshot)).toEqual(['The words']);

    // A reload is an ordinary opening of the library now.
    render(null, document.getElementById('app')!);
    await open(location.href);
    await until(() => expect(page()).toContain('Newest first'));
    await until(() => expect(page()).toContain('The words'));
    expect(await (await import('../app/src/storage')).loadAll()).toHaveLength(1);
  });

  it('gives way to the library when you go there', async () => {
    await open('/kona/app/?text=The%20words');
    await until(() => expect(page()).toContain('Kept.'));
    location.hash = '#/';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await until(() => expect(page()).toContain('Newest first'));
  });

  it('is shown to be copied when it cannot be kept', async () => {
    noStorage();
    await open('/kona/app/?text=The%20words');
    await until(() => expect(page()).toContain('That could not be kept.'));
    expect(page()).toContain('The words');
  });
});

describe('a library that will not open', () => {
  it('says so, and not that it is empty', async () => {
    noStorage();
    await open('/kona/app/');
    await until(() => expect(page()).toContain('Your library could not be read.'));
    expect(page()).not.toContain('Nothing kept');
  });
});
