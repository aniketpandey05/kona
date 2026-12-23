import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser, storage } from '#imports';
import { imageKey } from '../src/core/image';
import { addMark, createSpace, graveOf, setNote, type Space } from '../src/core/spaces';
import {
  changeSpace,
  importMarks,
  importSpaces,
  loadAllMarks,
  loadGone,
  loadMarks,
  loadSpaces,
  mergeDuplicatePages,
  rememberGone,
  removeMark,
  removeSpace,
  restoreMark,
  savePicture,
  saveSpace,
  syncStore,
  upsertMark,
} from '../src/core/store';
import { syncOnce, type Folder } from '../src/core/sync';
import type { Mark } from '../src/core/types';

/**
 * The extension's own store, at the points where it can lose something: a
 * highlight brought back, a backup read in, two tabs at once, and a library
 * with pictures in it being read for its words.
 */
const PICTURE = 'data:image/webp;base64,UklGRg==';

const mark = (id: string, more: Partial<Mark> = {}): Mark => ({
  id,
  site: 'web',
  pageId: 'https://example.org/a',
  pageTitle: 'A page',
  url: 'https://example.org/a',
  label: '',
  color: 'yellow',
  snapshot: `words of ${id}`,
  createdAt: 100,
  updatedAt: 100,
  ...more,
});

const PAGE = ['web', 'https://example.org/a'] as const;

beforeEach(() => localStorage.clear());

function folder(): { folder: Folder; text: () => string | null } {
  let held: string | null = null;
  return {
    folder: { read: async () => held, write: async (text) => void (held = text) },
    text: () => held,
  };
}

describe('bringing back a highlight that was deleted', () => {
  it('puts it back, drops the record, and says it is newer than the deletion', async () => {
    await upsertMark(mark('a'));
    await removeMark(...PAGE, 'a');
    const [record] = await loadGone();
    expect(record?.id).toBe('a');

    const back = await restoreMark(mark('a'));

    expect(await loadGone()).toEqual([]);
    expect((await loadMarks(...PAGE)).map((each) => each.id)).toEqual(['a']);
    expect(back.updatedAt).toBeGreaterThanOrEqual(record!.at);
    expect((await loadMarks(...PAGE))[0]?.updatedAt).toBe(back.updatedAt);
  });

  it('brings its picture back with it', async () => {
    const pictured = mark('p', { image: { src: 'x', index: 0, width: 1, height: 1, kept: true } });
    await upsertMark(pictured);
    await storage.setItem(imageKey('p'), PICTURE);
    await removeMark(...PAGE, 'p');
    expect(await storage.getItem(imageKey('p'))).toBeNull();
    await restoreMark(pictured, PICTURE);
    expect(await storage.getItem(imageKey('p'))).toBe(PICTURE);
  });

  it('survives every sync after that', async () => {
    const disk = folder();
    await upsertMark(mark('a'));
    await syncOnce(disk.folder, syncStore);
    await removeMark(...PAGE, 'a');
    await syncOnce(disk.folder, syncStore);
    await restoreMark(mark('a'));
    for (let pass = 0; pass < 3; pass += 1) await syncOnce(disk.folder, syncStore);
    expect((await loadAllMarks()).map((each) => each.id)).toEqual(['a']);
    expect(disk.text()).toContain('words of a');
  });
});

describe('reading a backup in', () => {
  it('brings back what was deleted here, and it stays', async () => {
    const disk = folder();
    await upsertMark(mark('a'));
    await upsertMark(mark('b'));
    await syncOnce(disk.folder, syncStore);
    await removeMark(...PAGE, 'a');
    await syncOnce(disk.folder, syncStore);

    expect(await importMarks([mark('a'), mark('b')])).toEqual({ added: 1, updated: 0 });
    for (let pass = 0; pass < 3; pass += 1) await syncOnce(disk.folder, syncStore);
    expect((await loadAllMarks()).map((each) => each.id).sort()).toEqual(['a', 'b']);
  });

  it('leaves the time alone on anything nobody deleted', async () => {
    await importMarks([mark('a')]);
    expect((await loadAllMarks())[0]?.updatedAt).toBe(100);
  });

  it('never replaces a newer copy', async () => {
    await upsertMark(mark('a', { note: 'newer', updatedAt: 500 }));
    expect(await importMarks([mark('a', { note: 'older' })])).toEqual({ added: 0, updated: 0 });
    expect((await loadAllMarks())[0]?.note).toBe('newer');
  });

  it('holds one copy of a highlight that has since moved to another page', async () => {
    await upsertMark(mark('a'));
    const moved = mark('a', { pageId: 'https://example.org/b', url: 'https://example.org/b', updatedAt: 900 });
    await importMarks([moved]);
    const all = await loadAllMarks();
    expect(all.map((each) => each.pageId)).toEqual(['https://example.org/b']);
  });

  it('files one from an old backup where its page looks for it', async () => {
    const tracked = 'https://example.org/a?utm_source=x';
    await importMarks([mark('a', { pageId: tracked, url: tracked })]);
    expect((await loadMarks(...PAGE)).map((each) => each.id)).toEqual(['a']);
  });

  it('adds a space, and gives back what one here is missing without undoing it', async () => {
    const old: Space = { ...setNote(createSpace('Upgrade', undefined, 100), 'Concluded', 200), markIds: ['a'] };
    const here: Space = { ...old, note: undefined, edited: undefined, name: 'Renamed', markIds: ['b'], updatedAt: 300 };
    await saveSpace(here);
    const other = createSpace('Another', undefined, 100);

    expect(await importSpaces([old, other])).toEqual({ added: 1, updated: 1 });

    const spaces = await loadSpaces();
    const merged = spaces.find((space) => space.id === old.id);
    expect(merged).toMatchObject({ name: 'Renamed', note: 'Concluded' });
    expect(merged?.markIds.sort()).toEqual(['a', 'b']);
    expect(spaces.some((space) => space.name === 'Another')).toBe(true);
  });

  it('brings back a space that was deleted, and it stays', async () => {
    const disk = folder();
    await upsertMark(mark('a'));
    const space = addMark(createSpace('Upgrade', undefined, 100), 'a', null, 110);
    await saveSpace(space);
    await syncOnce(disk.folder, syncStore);
    await removeSpace(space.id);
    expect((await loadGone()).map((one) => one.id)).toEqual([graveOf(space)]);
    await syncOnce(disk.folder, syncStore);
    expect(await loadSpaces()).toEqual([]);
    // The folder is told, so your other machines let it go too.
    const told = JSON.parse(disk.text()!) as { spaces?: Space[]; deleted: { id: string }[] };
    expect(told.spaces ?? []).toEqual([]);
    expect(told.deleted.map((one) => one.id)).toEqual([graveOf(space)]);

    await importSpaces([space]);
    expect(await loadGone()).toEqual([]);
    // Touched now, which is what beats the record the folder still holds.
    expect((await loadSpaces())[0]!.updatedAt).toBeGreaterThan(space.updatedAt);
    await syncOnce(disk.folder, syncStore);
    expect((await loadSpaces()).map((each) => each.name)).toEqual(['Upgrade']);
  });

  it('keeps a picture it has, and takes only a picture', async () => {
    await savePicture('a', PICTURE);
    await savePicture('a', 'data:image/webp;base64,AAAA');
    expect(await storage.getItem(imageKey('a'))).toBe(PICTURE);
    await expect(savePicture('b', 'https://example.org/b.png')).rejects.toThrow();
    expect(await storage.getItem(imageKey('b'))).toBeNull();
  });
});

describe('what a folder hands this store', () => {
  it('does not put an older copy over one changed since', async () => {
    await upsertMark(mark('a', { note: 'typed just now', updatedAt: 900 }));
    await syncStore.saveMarks!([mark('a', { note: 'from the folder', updatedAt: 500 })]);
    await syncStore.saveMark(mark('a', { note: 'from the folder', updatedAt: 500 }));
    expect((await loadAllMarks())[0]?.note).toBe('typed just now');
  });

  it('does not bring back one deleted since', async () => {
    await rememberGone('a', Date.now());
    await syncStore.saveMarks!([mark('a')]);
    expect(await loadAllMarks()).toEqual([]);
  });

  it('remembers a deletion at the time it was made, not the time it was heard', async () => {
    // Heard later, it would beat an edit a third machine made in between.
    const at = Date.now() - 60_000;
    await upsertMark(mark('a'));
    await syncStore.removeMark('a', at);
    expect(await loadGone()).toEqual([{ id: 'a', at }]);
  });

  it('merges a space with the one here now, not the one the pass read', async () => {
    const space = addMark(createSpace('Upgrade', undefined, 100), 'a', null, 110);
    await saveSpace(addMark(space, 'filed-since', null, 200));
    await syncStore.saveSpace(setNote(space, 'From the laptop', 150));
    const [held] = await loadSpaces();
    expect(held?.markIds).toEqual(['a', 'filed-since']);
    expect(held?.note).toBe('From the laptop');
  });
});

describe('two edits to one space at once', () => {
  it('both hold', async () => {
    const space = createSpace('Amoebas', undefined, 100);
    await saveSpace(space);
    await Promise.all(
      ['a', 'b', 'c'].map((id) => changeSpace(space.id, (now) => addMark(now, id))),
    );
    expect((await loadSpaces())[0]!.markIds).toEqual(['a', 'b', 'c']);
  });

  it('does not bring back a space that has gone', async () => {
    expect(await changeSpace('nowhere', (space) => addMark(space, 'a'))).toBeNull();
    expect(await loadSpaces()).toEqual([]);
  });
});

describe('highlights filed under an address they no longer answer to', () => {
  it('puts the first ones kept in a chat back with the chat', async () => {
    const chat = 'https://chatgpt.com/c/abc-1';
    await upsertMark(mark('a', { pageId: chat, url: chat }));
    expect(await mergeDuplicatePages()).toBe(1);
    expect((await loadMarks('chatgpt', 'abc-1')).map((each) => each.id)).toEqual(['a']);
    expect(await loadMarks('web', chat)).toEqual([]);
    expect(await mergeDuplicatePages()).toBe(0);
  });
});

describe('reading every highlight', () => {
  const local = browser.storage.local as unknown as Record<string, unknown>;
  const get = local.get;
  afterEach(() => {
    local.get = get;
    delete local.getKeys;
  });

  it('asks for the highlights and leaves the pictures where they are', async () => {
    await upsertMark(mark('a'));
    await storage.setItem(imageKey('a'), PICTURE);
    const asked: unknown[] = [];
    local.getKeys = async () => Object.keys(localStorage);
    local.get = async (wanted: unknown) => {
      asked.push(wanted);
      return (get as () => Promise<unknown>).call(local);
    };
    expect((await loadAllMarks()).map((each) => each.id)).toEqual(['a']);
    expect(asked).toEqual([['marks:web:https://example.org/a']]);
  });

  it('reads all of it where the browser cannot name its keys', async () => {
    await upsertMark(mark('a'));
    expect((await loadAllMarks()).map((each) => each.id)).toEqual(['a']);
    local.getKeys = async () => {
      throw new Error('not here');
    };
    expect((await loadAllMarks()).map((each) => each.id)).toEqual(['a']);
  });
});

/**
 * Two tabs on one page are two copies of this module with one storage between
 * them, each with a queue that knows nothing of the other's.
 */
describe('two tabs saving to one page at once', () => {
  const tab = async () => {
    vi.resetModules();
    return import('../src/core/store');
  };

  afterEach(() => {
    vi.useRealTimers();
    delete (navigator as { locks?: unknown }).locks;
  });

  /** The part of Web Locks this uses: one holder at a time, in turn. */
  function locks() {
    let last: Promise<unknown> = Promise.resolve();
    return {
      request: (_name: string, _options: unknown, held: () => Promise<unknown>) => {
        const mine = last.then(held);
        last = mine.catch(() => undefined);
        return mine;
      },
    };
  }

  const give = (value: unknown) =>
    Object.defineProperty(navigator, 'locks', { value, configurable: true });

  async function both(): Promise<number> {
    const [one, two] = [await tab(), await tab()];
    await Promise.all(
      Array.from({ length: 30 }, (_, at) => [
        one.upsertMark(mark(`one-${at}`)),
        two.upsertMark(mark(`two-${at}`)),
      ]).flat(),
    );
    return (await one.loadAllMarks()).length;
  }

  it('loses some where there are no locks, which is what this is for', async () => {
    expect(await both()).toBeLessThan(60);
  });

  it('loses none where there are', async () => {
    give(locks());
    expect(await both()).toBe(60);
  });

  it('saves anyway when the page sits on the lock', async () => {
    // The page shares this namespace, so it can hold the name for ever.
    give({
      request: (_name: string, options: { signal: AbortSignal }) =>
        new Promise((_done, fail) => {
          options.signal.addEventListener('abort', () => fail(new Error('aborted')));
        }),
    });
    const { upsertMark: save, loadAllMarks: all } = await tab();
    await save(mark('a'));
    expect((await all()).map((each) => each.id)).toEqual(['a']);
  });

  it('does not save twice when the page takes the lock away part way', async () => {
    give({
      request: async (_name: string, _options: unknown, held: () => Promise<unknown>) => {
        void held();
        throw new Error('stolen');
      },
    });
    const { upsertMark: save, loadAllMarks: all } = await tab();
    const writes = vi.spyOn((await import('#imports')).storage, 'setItem');
    await save(mark('a'));
    expect(writes).toHaveBeenCalledTimes(1);
    expect(await all()).toHaveLength(1);
  });

  it('still says so when a save fails', async () => {
    give(locks());
    const { upsertMark: save } = await tab();
    vi.spyOn((await import('#imports')).storage, 'setItem').mockRejectedValue(
      new Error('out of room'),
    );
    await expect(save(mark('a'))).rejects.toThrow(/out of room/);
  });
});
