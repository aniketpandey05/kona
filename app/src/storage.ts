import {
  deletedAt,
  mergeGone,
  outlives,
  prune,
  withoutGone,
  type Gone,
} from '../../src/core/gone';
import { isPicture, readMarks } from '../../src/core/markShape';
import { mergeSpace } from '../../src/core/spaceShare';
import { graveOf, originOf, type Space } from '../../src/core/spaces';
import type { SyncStore } from '../../src/core/sync';
import { DEFAULT_PENS } from '../../src/core/pens';
import { paged, type Mark, type PenId } from '../../src/core/types';

/**
 * The app has no chrome.storage, so highlights live in IndexedDB. One object
 * store keyed by id, with an index on when it was captured, the library is
 * almost always "newest first", and sorting in the database beats sorting a
 * few thousand records in JavaScript every time the list redraws.
 *
 * Spaces are a second store rather than rows in the first: there are a handful
 * of them against thousands of highlights, they are read all at once, and
 * keeping them apart means a space can never be mistaken for a highlight by
 * anything reading the library.
 */
const DB_NAME = 'kona';
const DB_VERSION = 2;
const MARKS = 'marks';
const SPACES = 'spaces';

/**
 * The bytes of kept pictures (18), in a database of their own.
 *
 * Not a third store in the first one. Adding a store means raising that
 * database's version, and an old tab of this library left open would hold the
 * version it has and block the new page from opening at all. A library that
 * will not open until you find and close another tab is worse than one with no
 * pictures in it.
 */
const PICTURES = 'kona-pictures';
const PICTURE = 'pictures';

function opened(
  name: string,
  version: number,
  make: (database: IDBDatabase) => void,
): () => Promise<IDBDatabase> {
  let open: Promise<IDBDatabase> | null = null;
  return () => {
    open ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, version);
      request.onupgradeneeded = () => make(request.result);
      request.onsuccess = () => {
        // So that this tab is never the old one standing in the way.
        request.result.onversionchange = () => {
          request.result.close();
          open = null;
        };
        resolve(request.result);
      };
      request.onerror = () => {
        // Asked again next time rather than remembered as broken.
        open = null;
        reject(request.error);
      };
    });
    return open;
  };
}

const library = opened(DB_NAME, DB_VERSION, (database) => {
  // Guarded, because this runs again on an upgrade from a version that
  // already made the first store, and creating it twice throws.
  if (!database.objectStoreNames.contains(MARKS)) {
    const store = database.createObjectStore(MARKS, { keyPath: 'id' });
    store.createIndex('createdAt', 'createdAt');
  }
  if (!database.objectStoreNames.contains(SPACES)) {
    database.createObjectStore(SPACES, { keyPath: 'id' });
  }
});
const pictures = opened(PICTURES, 1, (database) => {
  if (!database.objectStoreNames.contains(PICTURE)) database.createObjectStore(PICTURE);
});

function run<T>(
  name: string,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return (name === PICTURE ? pictures() : library()).then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(name, mode);
        const request = work(transaction.objectStore(name));
        request.onsuccess = () => resolve(request.result);
        // Report the transaction's error too: a failed write often surfaces there.
        request.onerror = () => reject(request.error);
        transaction.onerror = () => reject(transaction.error);
      }),
  );
}

/**
 * Many at once, each decided against the copy that is here now.
 *
 * In one transaction, because another tab of the library is writing to the
 * same store, and a decision made against a list read beforehand is one made
 * against whatever that tab has since replaced. Null leaves it as it was.
 */
function change<T extends { id: string }>(
  name: string,
  incoming: readonly T[],
  decide: (current: T | undefined, next: T) => T | null,
): Promise<{ added: number; updated: number }> {
  return library().then(
    (database) =>
      new Promise((resolve, reject) => {
        const took = { added: 0, updated: 0 };
        const transaction = database.transaction(name, 'readwrite');
        const store = transaction.objectStore(name);
        // One after another, so a file holding the same one twice has its
        // second copy weighed against its first.
        const step = (at: number) => {
          const next = incoming[at];
          if (!next) return;
          const asked = store.get(next.id) as IDBRequest<T | undefined>;
          asked.onsuccess = () => {
            const wanted = decide(asked.result, next);
            if (wanted) {
              if (asked.result) took.updated += 1;
              else took.added += 1;
              store.put(wanted);
            }
            step(at + 1);
          };
        };
        step(0);
        transaction.oncomplete = () => resolve(took);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      }),
  );
}

export async function loadAll(): Promise<Mark[]> {
  // The web library's door. A highlight saved here before the rename, or one
  // handed over by an extension the store has not finished reviewing, arrives
  // wearing `conversationId`; the reader is where it stops being that. It is
  // also what opens a library that a bad entry in a backup had already closed.
  const marks = await run<unknown[]>(MARKS, 'readonly', (store) => store.getAll());
  return readMarks(marks).sort((a, b) => b.createdAt - a.createdAt);
}

export async function save(mark: Mark): Promise<void> {
  // Both names on the way out as well, so this library and an older extension
  // reading the same backup file still agree about what a page is.
  await run(MARKS, 'readwrite', (store) => store.put(paged(mark)));
  notify();
}

export async function remove(id: string, at = Date.now()): Promise<void> {
  await run(MARKS, 'readwrite', (store) => store.delete(id));
  // Written down, or the next folder sync hands it straight back (gone.ts).
  rememberGone(id, at);
  // Nothing else points at its picture. Not worth failing the delete for.
  await run(PICTURE, 'readwrite', (store) => store.delete(id)).catch(() => undefined);
  notify();
}

/** The picture kept with a highlight, where one came in with a backup. */
export async function loadPicture(id: string): Promise<string | null> {
  try {
    const data = await run<unknown>(PICTURE, 'readonly', (store) => store.get(id));
    return isPicture(data) ? data : null;
  } catch {
    return null;
  }
}

export async function savePicture(id: string, data: string): Promise<void> {
  if (!isPicture(data)) throw new Error('That is not a picture Kona can keep.');
  await run(PICTURE, 'readwrite', (store) => store.put(data, id));
}

const GONE = 'kona:gone';

/** What this device has deleted, forgetting what is too old to matter. */
export function loadGone(now = Date.now()): Gone[] {
  try {
    const raw = localStorage.getItem(GONE);
    return prune(raw ? (JSON.parse(raw) as Gone[]) : [], now);
  } catch {
    // An unreadable list is the same as none: the sync falls back to handing
    // things back, which is where it was before any of this.
    return [];
  }
}

export function rememberGone(id: string, at = Date.now()): void {
  // No room left is survivable here: it is still deleted, it may come back on
  // the next sync, and that is not worth failing the delete for.
  write(GONE, mergeGone(loadGone(), [{ id, at }]));
}

/**
 * Import keeps whichever copy was edited most recently, as the extension does,
 * and as it does there, one that was deleted here comes back for good: its
 * record goes, and it says it was touched now, which is what beats the copy of
 * that record a synced folder may still hold.
 */
export async function importMarks(
  incoming: readonly Mark[],
): Promise<{ added: number; updated: number }> {
  const gone = loadGone();
  const back = incoming.map((mark) => mark.id).filter((id) => deletedAt(gone, id) !== undefined);
  const took = await change(MARKS, incoming.map(paged), (current, next) => {
    if (current) return next.updatedAt > current.updatedAt ? next : null;
    const at = deletedAt(gone, next.id);
    return at === undefined ? next : { ...next, updatedAt: Math.max(Date.now(), at) };
  });
  if (back.length > 0) write(GONE, withoutGone(loadGone(), back));
  if (took.added || took.updated) notify();
  return took;
}

export async function loadSpaces(): Promise<Space[]> {
  const spaces = await run<Space[]>(SPACES, 'readonly', (store) => store.getAll());
  return spaces.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveSpace(space: Space): Promise<void> {
  await run(SPACES, 'readwrite', (store) => store.put(space));
  notify();
}

export async function removeSpace(id: string, at = Date.now()): Promise<void> {
  const going = (await loadSpaces()).find((space) => space.id === id);
  await run(SPACES, 'readwrite', (store) => store.delete(id));
  // Written down as a highlight is, since a folder would hand it back too.
  if (going) rememberGone(graveOf(going), at);
  notify();
}

/**
 * Spaces from somewhere else, joined to the copies that are here rather than
 * written over them, for the same reason the extension does: a restore is
 * somebody recovering work, and burying a space they have been using under an
 * older copy is the one mistake there is no way back from.
 */
async function takeInSpaces(
  incoming: readonly Space[],
  asked = false,
): Promise<{ added: number; updated: number }> {
  // By where each came from: one that was handed over has an id of its own on
  // every device, so it has to be put under the id it has here first.
  const here = new Map((await loadSpaces()).map((space) => [originOf(space), space.id]));
  const gone = asked ? loadGone() : [];
  const took = await change(
    SPACES,
    incoming.map((space) => {
      const id = here.get(originOf(space));
      if (id !== undefined) return { ...space, id };
      // One deleted here and asked back says it was touched now, which is
      // what beats the record of deleting it that a folder may still hold.
      const deleted = deletedAt(gone, graveOf(space));
      return deleted === undefined
        ? space
        : { ...space, updatedAt: Math.max(Date.now(), deleted, space.updatedAt) };
    }),
    (current, next) => {
      if (!current) return next;
      const merged = mergeSpace(current, next);
      return JSON.stringify(merged) === JSON.stringify(current) ? null : merged;
    },
  );
  if (took.added || took.updated) notify();
  return took;
}

/** Spaces out of a backup. One that was deleted here comes back for good. */
export async function importSpaces(
  incoming: readonly Space[],
): Promise<{ added: number; updated: number }> {
  const took = await takeInSpaces(incoming, true);
  const gone = loadGone();
  const kept = withoutGone(gone, incoming.map(graveOf));
  if (kept.length < gone.length) write(GONE, kept);
  return took;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A phone with no room left still works; it just will not remember you.
  }
}

const BACKED_UP = 'kona:last-backup';

/**
 * When a backup was last downloaded from here, or null where Kona has no
 * record of one. Kept by the page whichever store it is reading, because the
 * page is what downloads it.
 */
export function lastBackup(): number | null {
  const at = read<number>(BACKED_UP);
  return typeof at === 'number' && Number.isFinite(at) ? at : null;
}

export function backedUp(at = Date.now()): void {
  write(BACKED_UP, at);
}

/**
 * The pens, on a device with no extension on it.
 *
 * Per device, like the extension's own palette, because Free does not sync
 * (12, rule 7). A phone that has never had the extension gets its own four to
 * begin with and its own additions, and that is the honest answer rather than
 * a palette that pretends to follow you.
 */
const PENS = 'kona:pens';

export function loadPens(): PenId[] {
  const kept = ownPens();
  return kept.length > 0 ? kept : [...DEFAULT_PENS];
}

/** Only the ones somebody chose here, which is none until they have. */
export function ownPens(): PenId[] {
  const kept = read<PenId[]>(PENS);
  return Array.isArray(kept) ? kept : [];
}

export function savePens(pens: readonly PenId[]): void {
  write(PENS, [...pens]);
  notify();
}

// The share route saves and then hands over to the library, which is a separate
// render; let anything listening know the store moved underneath it.
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

/**
 * The same library, open in another tab.
 *
 * This set only ever reached the page it was declared on, so a second tab of
 * the library held a copy of the store from whenever it was opened and never
 * heard about anything after that: a space made in one never appeared in the
 * other. The same store, two tabs, two answers.
 *
 * Nothing the browser gives you covers both halves on its own. Highlights and
 * spaces are in IndexedDB, which fires no cross-tab event at all, so the
 * channel is what carries those. The pens are in localStorage, which fires
 * `storage` in the *other* tabs natively, and that is the half that still
 * works where a channel cannot be made. Neither fires in the tab that did the
 * writing, so this cannot loop.
 */
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('kona-store') : null;
if (channel) channel.onmessage = tell;
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    // A key of null is the whole store being cleared, which is also news.
    if (event.key === null || event.key.startsWith('kona')) tell();
  });
}

const notify = () => {
  tell();
  // Posting can throw where the channel has been closed by the page going
  // away. Telling this tab is the part that must not be lost.
  try {
    channel?.postMessage('changed');
  } catch {
    // Another tab will catch up on its next read.
  }
};

export function watch(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/**
 * The library, as the sync engine is allowed to see it, where this page holds
 * it. Where the extension does, the engine is given the extension's instead
 * (`source.ts`): for a while it was given this one either way, and what it
 * kept in step with the folder was a library nobody had anything in.
 */
export const syncStore: SyncStore = {
  marks: () => loadAll(),
  spaces: () => loadSpaces(),
  deleted: async () => loadGone(),
  removeMark: (id, at) => remove(id, at),
  saveMark: (mark) => takeMarks([mark]),
  saveMarks: (marks) => takeMarks(marks),
  saveSpace: async (space) => void (await takeInSpaces([space])),
  removeSpace: (id, at) => removeSpace(id, at),
};

/** Copies out of the folder, which never win over a later change made here. */
async function takeMarks(incoming: readonly Mark[]): Promise<void> {
  const gone = loadGone();
  const took = await change(MARKS, incoming.map(paged), (current, next) => {
    if (current) return next.updatedAt > current.updatedAt ? next : null;
    return outlives(deletedAt(gone, next.id), next.updatedAt) ? null : next;
  });
  if (took.added || took.updated) notify();
}
