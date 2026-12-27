import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addMark, createSpace, setNote, type Space } from '../src/core/spaces';
import { syncOnce } from '../src/core/sync';
import type { Mark } from '../src/core/types';
import { fakeIndexedDB, installIndexedDB, type FakeIndexedDB } from './support/idb';

/**
 * The page's own store, which is the whole library on a phone.
 *
 * It answers to the same rules as the extension's (`store.test.ts`): what was
 * changed last wins, a space is joined and never written over, and something
 * deleted and then brought back stays back.
 */
const PICTURE = 'data:image/png;base64,iVBORw0KGgo=';
let database: FakeIndexedDB;
let store: typeof import('../app/src/storage');

const mark = (id: string, more: Partial<Mark> = {}): Mark => ({
  id,
  site: 'web',
  pageId: 'p',
  pageTitle: 'A page',
  url: 'https://example.org/a',
  label: '',
  color: 'yellow',
  snapshot: `The words of ${id}`,
  createdAt: 1000,
  updatedAt: 1000,
  ...more,
});
const ids = async () => (await store.loadAll()).map((each) => each.id).sort();

/** Puts something in the database that this copy of Kona would not. */
async function raw(value: unknown) {
  await store.loadAll();
  await new Promise<void>((done) => {
    const open = indexedDB.open('kona', 2);
    open.onsuccess = () => {
      const put = open.result.transaction('marks', 'readwrite').objectStore('marks').put(value);
      put.onsuccess = () => done();
    };
  });
}

beforeEach(async () => {
  localStorage.clear();
  database = installIndexedDB();
  vi.resetModules();
  store = await import('../app/src/storage');
});

describe('a library somebody already has', () => {
  it('opens even where one entry in it is broken', async () => {
    // One highlight with a number for its tags, from a backup nobody looked
    // inside, stopped every screen of the library from drawing.
    await store.save(mark('good'));
    await raw({ ...mark('odd'), tags: 7, note: ['x'] });
    await raw({ id: 'nothing-else' });
    const all = await store.loadAll();
    expect(all.map((each) => each.id).sort()).toEqual(['good', 'odd']);
    expect(all.every((each) => each.tags === undefined || Array.isArray(each.tags))).toBe(true);
  });

  it('keeps pictures where an old tab cannot stand in the way', async () => {
    await store.save(mark('a'));
    await store.savePicture('a', PICTURE);
    expect(await store.loadPicture('a')).toBe(PICTURE);
    // Its own database, so the one the library is in keeps its version.
    expect(database.rows('kona-pictures', 'pictures')).toEqual([['a', PICTURE]]);
    await store.remove('a');
    expect(await store.loadPicture('a')).toBeNull();
  });

  it('keeps nothing as a picture that is not one', async () => {
    await expect(store.savePicture('a', 'https://example.org/a.png')).rejects.toThrow();
    expect(await store.loadPicture('a')).toBeNull();
  });

  it('still opens where pictures cannot be kept at all', async () => {
    const real = fakeIndexedDB();
    const open = real.open.bind(real);
    real.open = (name, version) => {
      if (name === 'kona-pictures') throw new DOMException('No', 'QuotaExceededError');
      return open(name, version);
    };
    Object.defineProperty(globalThis, 'indexedDB', { value: real, configurable: true });
    await store.save(mark('a'));
    await store.remove('a');
    expect(await store.loadPicture('a')).toBeNull();
    expect(await ids()).toEqual([]);
  });
});

describe('bringing things in', () => {
  it('keeps whichever copy was changed last', async () => {
    await store.save(mark('a', { note: 'here', updatedAt: 5000 }));
    await store.save(mark('b', { note: 'here', updatedAt: 1000 }));
    expect(
      await store.importMarks([
        mark('a', { note: 'file', updatedAt: 2000 }),
        mark('b', { note: 'file', updatedAt: 2000 }),
        mark('c'),
        mark('c', { note: 'twice', updatedAt: 3000 }),
      ]),
    ).toEqual({ added: 1, updated: 2 });
    const notes = Object.fromEntries((await store.loadAll()).map((each) => [each.id, each.note]));
    expect(notes).toEqual({ a: 'here', b: 'file', c: 'twice' });
  });

  it('joins a space to the one that is here', async () => {
    const space = addMark(createSpace('Amoebas', undefined, 10), 'a', null, 20);
    await store.saveSpace(setNote(space, 'What I concluded', 100));
    const older: Space = { ...addMark(space, 'b', null, 15), updatedAt: 9_999 };
    expect(await store.importSpaces([older])).toEqual({ added: 0, updated: 1 });
    const [held] = await store.loadSpaces();
    expect([...held!.markIds].sort()).toEqual(['a', 'b']);
    expect(held!.note).toBe('What I concluded');
  });

  it('brings back what was deleted, past the folder that remembers it', async () => {
    await store.save(mark('a'));
    await store.remove('a');
    const folder = {
      text: JSON.stringify({ app: 'kona', version: 2, marks: [], deleted: store.loadGone() }),
      read: async () => folder.text,
      write: async (next: string) => void (folder.text = next),
    };
    await store.importMarks([mark('a')]);
    expect(store.loadGone()).toEqual([]);
    await syncOnce(folder, store.syncStore);
    await syncOnce(folder, store.syncStore);
    expect(await ids()).toEqual(['a']);
  });
});

describe('a folder pass', () => {
  it('does not take an older copy over one changed since it looked', async () => {
    await store.save(mark('a', { note: 'now', updatedAt: 5000 }));
    await store.syncStore.saveMarks!([mark('a', { note: 'then', updatedAt: 2000 }), mark('b')]);
    expect((await store.loadAll()).find((each) => each.id === 'a')!.note).toBe('now');
    expect(await ids()).toEqual(['a', 'b']);
  });

  it('does not bring back what was deleted while it was running', async () => {
    await store.save(mark('a'));
    await store.remove('a');
    await store.syncStore.saveMarks!([mark('a')]);
    expect(await ids()).toEqual([]);
  });

  it('leaves a deleted space deleted', async () => {
    // Made a while ago. Made in the same millisecond as it is deleted, the
    // deletion is not later than it, and a tie goes to the copy.
    const space = createSpace('Amoebas', undefined, 100);
    const folder = { text: null as string | null, read: async () => folder.text, write: async (next: string) => void (folder.text = next) };
    await store.saveSpace(space);
    await syncOnce(folder, store.syncStore);
    await store.removeSpace(space.id);
    await syncOnce(folder, store.syncStore);
    expect(await store.loadSpaces()).toEqual([]);
    expect(JSON.parse(folder.text!).spaces ?? []).toEqual([]);
  });

  it('lets a space read back in from a backup stay, after the folder heard it was deleted', async () => {
    const space = createSpace('Amoebas', undefined, 100);
    const folder = { text: null as string | null, read: async () => folder.text, write: async (next: string) => void (folder.text = next) };
    await store.saveSpace(space);
    await syncOnce(folder, store.syncStore);
    await store.removeSpace(space.id);
    await syncOnce(folder, store.syncStore);
    await store.importSpaces([space]);
    await syncOnce(folder, store.syncStore);
    expect((await store.loadSpaces()).map((each) => each.name)).toEqual(['Amoebas']);
  });
});

describe('asking the browser to hold on to it', () => {
  const asked = vi.fn(async () => true);
  const at = async (here: { standalone?: boolean; vendor?: string; held?: boolean }) => {
    asked.mockClear();
    vi.stubGlobal('navigator', {
      userAgent: '',
      vendor: here.vendor ?? 'Google Inc.',
      standalone: here.standalone,
      storage: { persist: asked, persisted: async () => here.held === true },
    });
    vi.resetModules();
    await (await import('../app/src/install')).holdOn();
    vi.unstubAllGlobals();
    return asked.mock.calls.length;
  };

  it('happens in the installed app and on Apple devices, and nowhere else', async () => {
    expect(await at({ standalone: true })).toBe(1);
    expect(await at({ vendor: 'Apple Computer, Inc.' })).toBe(1);
    expect(await at({})).toBe(0);
    // Firefox would put a question on the screen.
    expect(await at({ vendor: '' })).toBe(0);
  });

  it('happens once', async () => {
    expect(await at({ standalone: true, held: true })).toBe(0);
  });

  it('is no trouble where there is no such thing', async () => {
    vi.stubGlobal('navigator', { userAgent: '' });
    vi.resetModules();
    await expect((await import('../app/src/install')).holdOn()).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });
});
