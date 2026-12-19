/**
 * As much of IndexedDB as Kona uses, in memory.
 *
 * The test environment has none, which is why nothing that restored a backup
 * or synced a folder through the library page was ever tried against it. This
 * keeps the two properties the code relies on: a transaction runs alone, and
 * stays open for as long as its requests keep asking for more.
 */

type Rows = Map<IDBValidKey, unknown>;
interface Held {
  version: number;
  stores: Map<string, { keyPath: string | null; rows: Rows }>;
  /** Transactions waiting their turn. */
  turn: Promise<void>;
}

interface FakeRequest {
  result: unknown;
  error: unknown;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}

const request = (): FakeRequest => ({
  result: undefined,
  error: null,
  onsuccess: null,
  onerror: null,
});

/** What a real one would have stored, where it can be copied at all. */
const copied = (value: unknown): unknown => {
  try {
    return structuredClone(value);
  } catch {
    // A directory handle, which the real thing can clone and this cannot.
    return value;
  }
};

export function fakeIndexedDB() {
  const held = new Map<string, Held>();
  const connections: Array<{ onversionchange?: (() => void) | null }> = [];

  function transaction(database: Held, name: string) {
    const waiting: Array<() => void> = [];
    const tx = {
      error: null as unknown,
      oncomplete: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onabort: null as (() => void) | null,
      objectStore: () => {
        const { keyPath, rows } = database.stores.get(name)!;
        const ask = (work: () => unknown) => {
          const asked = request();
          waiting.push(() => {
            try {
              asked.result = copied(work());
            } catch (error) {
              asked.error = error;
              asked.onerror?.();
              return;
            }
            asked.onsuccess?.();
          });
          return asked;
        };
        return {
          get: (key: IDBValidKey) => ask(() => rows.get(key)),
          getAll: () => ask(() => [...rows.values()]),
          getAllKeys: () => ask(() => [...rows.keys()]),
          count: () => ask(() => rows.size),
          put: (value: Record<string, IDBValidKey>, key?: IDBValidKey) =>
            ask(() => {
              const at = keyPath ? value[keyPath]! : key!;
              if (at === undefined) throw new Error('No key to keep this under');
              rows.set(at, copied(value));
              return at;
            }),
          delete: (key: IDBValidKey) => ask(() => void rows.delete(key)),
          createIndex: () => undefined,
        };
      },
    };
    const before = database.turn;
    database.turn = (async () => {
      await before;
      await Promise.resolve();
      while (waiting.length > 0) {
        waiting.shift()!();
        await Promise.resolve();
      }
      tx.oncomplete?.();
    })();
    return tx;
  }

  return {
    /** Tells every connection it has to let go, as a newer tab would. */
    takeAway: () => connections.splice(0).forEach((each) => each.onversionchange?.()),
    /** What is in one store, for a test to look at. */
    rows: (name: string, store: string) => [...(held.get(name)?.stores.get(store)?.rows ?? [])],
    open(name: string, version = 1) {
      const opening = request() as FakeRequest & { onupgradeneeded: (() => void) | null };
      opening.onupgradeneeded = null;
      queueMicrotask(() => {
        const fresh = !held.has(name);
        const database: Held = held.get(name) ?? {
          version: 0,
          stores: new Map(),
          turn: Promise.resolve(),
        };
        held.set(name, database);
        const connection = {
          onversionchange: null as (() => void) | null,
          objectStoreNames: { contains: (store: string) => database.stores.has(store) },
          createObjectStore: (store: string, options?: { keyPath?: string }) => {
            database.stores.set(store, { keyPath: options?.keyPath ?? null, rows: new Map() });
            return { createIndex: () => undefined };
          },
          transaction: (store: string) => transaction(database, store),
          close: () => undefined,
        };
        connections.push(connection);
        opening.result = connection;
        if (fresh || version > database.version) {
          database.version = version;
          opening.onupgradeneeded?.();
        }
        opening.onsuccess?.();
      });
      return opening;
    },
  };
}

export type FakeIndexedDB = ReturnType<typeof fakeIndexedDB>;

let current: FakeIndexedDB | undefined;

/**
 * Puts one where the browser's would be, empty.
 *
 * Whoever is holding the last one is made to let go of it first. Without that
 * a test looks at the new database while the page writes to the old one, and
 * *nothing was written here* passes whatever was written.
 */
export function installIndexedDB(): FakeIndexedDB {
  current?.takeAway();
  const fake = fakeIndexedDB();
  current = fake;
  Object.defineProperty(globalThis, 'indexedDB', { value: fake, configurable: true });
  return fake;
}
