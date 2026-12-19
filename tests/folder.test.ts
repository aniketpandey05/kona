import { beforeEach, describe, expect, it } from 'vitest';
import { browserFolders, setScope } from '../src/core/folder';
import { asScope, narrowed, SYNC_FILE, syncOnce, type SyncStore } from '../src/core/sync';
import type { Mark } from '../src/core/types';
import { fakeDirectory, type FakeDirectory } from './support/directory';
import { installIndexedDB, type FakeIndexedDB } from './support/idb';

/**
 * The half of the folder that needs a browser, against a stand-in for one.
 *
 * Every failure to read the file used to be taken for there being no file, and
 * what comes after that is writing this machine's library over it. That costs
 * everything exactly once: on a replacement computer, where the folder is the
 * only copy and the drive has not finished bringing it down.
 */
let database: FakeIndexedDB;
let directory: FakeDirectory;

const held = JSON.stringify({
  app: 'kona',
  version: 2,
  exportedAt: 1,
  marks: [{ id: 'only-copy', site: 'web', pageId: 'p', snapshot: 'The only copy' }],
});

const empty = (): SyncStore => ({
  marks: async () => [] as Mark[],
  spaces: async () => [],
  deleted: async () => [],
  saveMark: async () => undefined,
  saveSpace: async () => undefined,
  removeMark: async () => undefined,
});

beforeEach(() => {
  database = installIndexedDB();
  directory = fakeDirectory('MyDrive', held);
  window.showDirectoryPicker = async () => directory.handle;
});

async function chosen() {
  const picked = await browserFolders.pick();
  return picked!.folder;
}

describe('reading the file in a folder', () => {
  it('says there is none only when there is none', async () => {
    const folder = await chosen();
    directory.text = null;
    expect(await folder.read()).toBeNull();
    directory.text = held;
    expect(await folder.read()).toBe(held);
  });

  it.each(['NotReadableError', 'NotAllowedError', 'InvalidStateError', 'NotFoundError'])(
    'says so when the file will not open (%s), and writes nothing',
    async (kind) => {
      const folder = await chosen();
      directory.failReading = kind;
      await expect(folder.read()).rejects.toThrow(/nothing was written/);
      await expect(syncOnce(folder, empty())).rejects.toThrow(/nothing was written/);
      expect(directory.writes).toBe(0);
      expect(directory.text).toBe(held);
    },
  );

  it.each(['NotAllowedError', 'TypeMismatchError', 'SecurityError'])(
    'says so when the folder will not be looked in (%s)',
    async (kind) => {
      const folder = await chosen();
      directory.failFinding = kind;
      await expect(syncOnce(folder, empty())).rejects.toThrow(/nothing was written/);
      expect(directory.writes).toBe(0);
    },
  );

  it('leaves the old file whole when a write goes wrong', async () => {
    const folder = await chosen();
    directory.failWriting = 'QuotaExceededError';
    await expect(folder.write('half of')).rejects.toThrow();
    expect(directory.text).toBe(held);
  });
});

describe('what a folder carries, as it is remembered', () => {
  it('is null until somebody has been asked', async () => {
    await chosen();
    expect(await browserFolders.scope()).toBeNull();
    await setScope({ kind: 'spaces', origins: ['w'] });
    expect(await browserFolders.scope()).toEqual({ kind: 'spaces', origins: ['w'] });
  });

  it('is null for a folder that was connected without asking', async () => {
    // What 1.7 left behind: a folder, and *everything* written beside it by
    // the screen rather than by anybody.
    await chosen();
    const open = indexedDB.open('kona-folder', 1);
    await new Promise<void>((done) => {
      open.onsuccess = () => {
        const put = open.result
          .transaction('handle', 'readwrite')
          .objectStore('handle')
          .put({ kind: 'everything' }, 'scope');
        put.onsuccess = () => done();
      };
    });
    expect(database.rows('kona-folder', 'handle').map(([key]) => key)).toContain('scope');
    expect(await browserFolders.savedName()).toBe('MyDrive');
    expect(await browserFolders.scope()).toBeNull();
  });

  it('is asked again for a different folder', async () => {
    await chosen();
    await setScope({ kind: 'everything' });
    directory = fakeDirectory('Shared with work');
    await chosen();
    expect(await browserFolders.scope()).toBeNull();
  });

  it('reads nothing it cannot understand as everything', () => {
    for (const value of [null, undefined, 'everything', {}, { kind: 'all' }, { kind: 'spaces' }]) {
      expect(asScope(value)).toBeNull();
    }
    expect(asScope({ kind: 'spaces', origins: ['a', 3], leaving: ['b'] })).toEqual({
      kind: 'spaces',
      origins: ['a'],
      leaving: ['b'],
    });
  });

  it('remembers what has to come out when it carries less', () => {
    const wanted = { kind: 'spaces', origins: ['a'] } as const;
    expect(narrowed({ kind: 'everything' }, wanted, ['a', 'b'])).toEqual({
      ...wanted,
      leaving: ['b'],
    });
    expect(narrowed({ kind: 'spaces', origins: ['a', 'c'], leaving: ['d'] }, wanted, ['a'])).toEqual({
      ...wanted,
      leaving: ['c', 'd'],
    });
    // Asked for more, so there is nothing to take out.
    expect(narrowed({ kind: 'spaces', origins: ['a'] }, { kind: 'spaces', origins: ['a', 'b'] }, [])).toEqual({
      kind: 'spaces',
      origins: ['a', 'b'],
    });
    expect(narrowed(wanted, { kind: 'everything' }, ['a'])).toEqual({ kind: 'everything' });
  });
});

it('keeps the one file under the name every Kona looks for', () => {
  expect(SYNC_FILE).toBe('kona-library.json');
});
