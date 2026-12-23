import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dropExtensionSpace,
  importIntoExtension,
  loadExtensionGone,
  loadExtensionImage,
  loadExtensionMarks,
  loadExtensionPens,
  loadExtensionSpaces,
  meetExtension,
  openInExtension,
  removeExtensionMark,
  removeExtensionMarkById,
  saveExtensionMark,
  saveExtensionPens,
  saveExtensionPicture,
  saveExtensionSpace,
  takeExtensionMarks,
  takeExtensionSpace,
  watchExtension,
} from '../app/src/bridge';
import { BRIDGE, BRIDGE_CAN } from '../src/core/bridge';
import script from '../src/entrypoints/bridge.content';
import { linkToMark } from '../src/core/link';
import { addMark, createSpace, graveOf, setNote } from '../src/core/spaces';
import { paged, type Mark } from '../src/core/types';
import { browser } from './support/imports-mock';

/**
 * The page's half of the bridge talking to the content script that ships.
 *
 * `bridgeRoundTrip` does this with a stand-in for the extension, which is how
 * a request the extension had never heard of went unnoticed. This is the real
 * file, and what it stores is looked at where it stores it.
 */
// WXT puts this on the page before the script runs.
vi.hoisted(() => Object.assign(globalThis, { defineContentScript: (script: unknown) => script }));

const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';
const sent: unknown[] = [];
let opened: unknown = { opened: true };
const heard: EventListener[] = [];

const mark = (id: string, more: Partial<Mark> = {}): Mark => ({
  id,
  site: 'web',
  pageId: 'https://example.org/a',
  pageTitle: 'A page',
  url: 'https://example.org/a',
  label: '',
  color: 'yellow',
  snapshot: `The words of ${id}`,
  createdAt: 1000,
  updatedAt: 1000,
  ...more,
});
/** Sent by something that is not our page's code, past the types. */
const anything = (value: unknown) => value as never;

beforeAll(() => {
  Object.assign(globalThis, {
    browser: {
      ...browser,
      runtime: {
        ...browser.runtime,
        getManifest: () => ({ version: '1.8.0' }),
        sendMessage: async (message: unknown) => {
          sent.push(message);
          return opened;
        },
      },
    },
  });
  window.postMessage = ((data: unknown, targetOrigin?: string) => {
    const event = new MessageEvent('message', {
      data: structuredClone(data),
      origin: targetOrigin && targetOrigin !== '*' ? targetOrigin : location.origin,
    });
    Object.defineProperty(event, 'source', { value: window, configurable: true });
    queueMicrotask(() => window.dispatchEvent(event));
  }) as typeof window.postMessage;
  const real = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, 'addEventListener').mockImplementation(((
    kind: string,
    listener: EventListener,
  ) => {
    heard.push(listener);
    real(kind, listener);
  }) as typeof window.addEventListener);
  (script as unknown as { main: () => void }).main();
  spy.mockRestore();
});
afterAll(() => heard.forEach((listener) => window.removeEventListener('message', listener)));

beforeEach(() => {
  localStorage.clear();
  sent.length = 0;
  opened = { opened: true };
});

describe('what the extension says it can do', () => {
  it('is said when it is met', async () => {
    const met = await meetExtension();
    expect(met?.version).toBe('1.8.0');
    expect([...met!.can].sort()).toEqual([...BRIDGE_CAN].sort());
  });
});

describe('a highlight arriving from the page', () => {
  it('is kept whole, with fields this copy has no name for', async () => {
    const whole = mark('m1', {
      note: 'mine',
      tags: ['a', 'b'],
      color: '#14b8a6@45',
      archivedAt: 5,
      order: 2,
      quote: {
        exact: 'The words of m1',
        prefix: 'before ',
        suffix: ' after',
        start: 4,
        ...({ landing: { start: 'The words', end: 'of m1' } } as object),
      },
      ...({ source: 'later', frame: { host: 'example.org' } } as object),
    });
    await saveExtensionMark(whole);
    // With the old names beside the new, for a Kona that only knows those.
    expect(await loadExtensionMarks()).toEqual([paged(whole)]);
  });

  it('is refused when it is not one, and nothing is stored', async () => {
    for (const bad of [null, 7, {}, { id: 'x' }, { ...mark('m'), snapshot: 4, id: 3 }]) {
      await expect(saveExtensionMark(anything(bad))).rejects.toThrow('That is not a highlight.');
    }
    expect(await loadExtensionMarks()).toEqual([]);
  });

  it('does not take the library down with it', async () => {
    await saveExtensionMark(anything({ ...mark('m1'), tags: 7, note: {}, color: 'url(x)' }));
    const [kept] = await loadExtensionMarks();
    expect(kept).toMatchObject({ id: 'm1', color: 'yellow' });
    expect(kept!.tags).toBeUndefined();
    expect(kept!.note).toBeUndefined();
  });

  it('gets no link out of an address that is a script', async () => {
    await saveExtensionMark(mark('m1', { url: 'javascript:alert(1)' }));
    const [kept] = await loadExtensionMarks();
    expect(linkToMark(kept!)).toBe('');
  });
});

describe('spaces and pens arriving from the page', () => {
  it('keeps a space whole', async () => {
    const space = setNote(addMark(createSpace('Amoebas', 'How?', 10), 'm1', null, 20), 'So far', 30);
    await saveExtensionSpace({ ...space, position: 2, labels: ['bio'], links: [{ url: 'https://a.example/', addedAt: 1 }] });
    expect(await loadExtensionSpaces()).toMatchObject([
      { ...space, position: 2, labels: ['bio'], links: [{ url: 'https://a.example/', addedAt: 1 }] },
    ]);
  });

  it('refuses what is not one', async () => {
    for (const bad of [null, 'x', {}, { id: 'a' }]) {
      await expect(saveExtensionSpace(anything(bad))).rejects.toThrow('That is not a space.');
    }
    expect(await loadExtensionSpaces()).toEqual([]);
  });

  it('drops a pen that is not a colour', async () => {
    await saveExtensionPens(anything(['yellow', 'javascript:x', 4, '#14b8a6@45']));
    expect(await loadExtensionPens()).toEqual(['yellow', '#14b8a6@45']);
  });
});

describe('what a folder pass needs', () => {
  it('can be told what was deleted, and when', async () => {
    await saveExtensionMark(mark('m1'));
    await removeExtensionMark('web', 'https://example.org/a', 'm1');
    expect(await loadExtensionGone()).toEqual([{ id: 'm1', at: expect.any(Number) }]);
  });

  it('deletes by id, at the time it was deleted elsewhere', async () => {
    await saveExtensionMark(mark('m1'));
    const at = Date.now() - 5000;
    await removeExtensionMarkById('m1', at);
    expect(await loadExtensionMarks()).toEqual([]);
    expect(await loadExtensionGone()).toEqual([{ id: 'm1', at }]);
    await expect(removeExtensionMarkById('m2', NaN)).rejects.toThrow('A deletion needs a time.');
  });

  it('never takes an older copy over a newer one', async () => {
    await saveExtensionMark(mark('m1', { note: 'newer', updatedAt: 5000 }));
    await takeExtensionMarks([mark('m1', { note: 'older', updatedAt: 2000 }), mark('m2')]);
    const held = await loadExtensionMarks();
    expect(held.find((each) => each.id === 'm1')?.note).toBe('newer');
    expect(held).toHaveLength(2);
  });

  it('deletes a space, at the time it was deleted on another machine', async () => {
    const space = createSpace('Amoebas', undefined, 10);
    await saveExtensionSpace(space);
    const at = Date.now() - 5000;
    await dropExtensionSpace(space.id, at);
    expect(await loadExtensionSpaces()).toEqual([]);
    expect(await loadExtensionGone()).toEqual([{ id: graveOf(space), at }]);
    await expect(dropExtensionSpace(space.id, NaN)).rejects.toThrow('A deletion needs a time.');
  });

  it('joins a space to the one that is there', async () => {
    const space = createSpace('Amoebas', undefined, 10);
    await saveExtensionSpace(addMark(space, 'm1', null, 20));
    await takeExtensionSpace(addMark(space, 'm2', null, 15));
    const [held] = await loadExtensionSpaces();
    expect([...held!.markIds].sort()).toEqual(['m1', 'm2']);
  });
});

describe('a backup arriving from the page', () => {
  it('goes in, and says what it did', async () => {
    await saveExtensionMark(mark('m1', { updatedAt: 9000 }));
    const took = await importIntoExtension({
      marks: [mark('m1'), mark('m2'), anything({ id: 1 })],
      spaces: [addMark(createSpace('Amoebas', undefined, 10), 'm2', null, 20), anything('x')],
      pens: ['yellow', '#14b8a6@45', anything('nonsense')],
    });
    expect(took.marks).toEqual({ added: 1, updated: 0 });
    expect(took.spaces).toEqual({ added: 1, updated: 0 });
    expect(took.pens).toBe(1);
    expect((await loadExtensionPens()).at(-1)).toBe('#14b8a6@45');
  });

  it('takes a picture, and nothing that is not one', async () => {
    await saveExtensionPicture('m1', PICTURE);
    expect(await loadExtensionImage('m1')).toBe(PICTURE);
    for (const bad of ['https://example.org/a.png', 'data:image/svg+xml;base64,AAAA', 'data:text/html,x', 7]) {
      await expect(saveExtensionPicture('m2', anything(bad))).rejects.toThrow();
    }
    expect(await loadExtensionImage('m2')).toBeNull();
  });
});

describe('opening a highlight', () => {
  it('is handed to the background, which is what can', async () => {
    await openInExtension(mark('m1'));
    expect(sent).toEqual([{ type: 'open-mark', mark: paged(mark('m1')) }]);
  });

  it.each([[{ opened: false }], [null], [undefined]])('says so when it did not (%o)', async (answer) => {
    opened = answer;
    await expect(openInExtension(mark('m1'))).rejects.toThrow('could not be opened');
  });
});

describe('hearing that something changed', () => {
  it('covers spaces, and says it once for a burst', async () => {
    const told = vi.fn();
    const stop = watchExtension(told);
    await saveExtensionMark(mark('m1'));
    await saveExtensionMark(mark('m2'));
    await saveExtensionSpace(createSpace('Amoebas'));
    await vi.waitFor(() => expect(told).toHaveBeenCalled());
    await new Promise((done) => setTimeout(done, 80));
    expect(told).toHaveBeenCalledTimes(1);
    told.mockClear();
    await saveExtensionSpace(createSpace('Cells'));
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(1));
    stop();
  });

  it('is never mistaken for a reply', async () => {
    window.postMessage({ source: BRIDGE, id: 'nobody', reply: { kind: 'marks', marks: [mark('x')] } }, location.origin);
    expect(await loadExtensionMarks()).toEqual([]);
  });
});
