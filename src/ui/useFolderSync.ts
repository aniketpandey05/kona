import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  EVERYTHING,
  narrowed,
  syncOnce,
  type Chosen,
  type FolderSource,
  type Scope,
  type Synced,
  type SyncStore,
} from '../core/sync';
import { originOf } from '../core/spaces';

/**
 * Keeping a library in step with the folder, for as long as this is running.
 *
 * In a browser that means while the library is open and not otherwise. A
 * service worker that woke up to sync would be the better answer and
 * Manifest V3 does not really allow one; they are stopped after a few
 * seconds of quiet, so rather than pretend, this syncs when you are looking
 * at your highlights, which is when it matters and when you would notice it
 * had not.
 *
 * The desktop app is the same hook with nothing taken away: its window can be
 * shut to the tray and the renderer keeps running, so there the sync really is
 * always on. Which folder and which library it works on are both arguments,
 * because that is the entire difference between the places this runs.
 *
 * **Nothing is written until somebody has said what the folder may carry.**
 * Everybody it is shared with can read all of it, and Kona cannot see who that
 * is. So a folder is connected and then asked about, and one that was
 * connected by a Kona that never asked is asked about before it is written to
 * again. `needs-choice` is that state, and it has no timer.
 */

/** Often enough to feel live, seldom enough to be invisible on a laptop. */
const EVERY = 12_000;

export type SyncState =
  | { kind: 'unsupported' }
  | { kind: 'off' }
  | { kind: 'needs-permission'; name: string }
  /** Connected, and nobody has said what may go in it. */
  | { kind: 'needs-choice'; name: string }
  | {
      kind: 'on';
      name: string;
      /** When a pass last worked. Kept through one that did not. */
      at: number | null;
      busy: boolean;
      trouble: string | null;
      /** What this folder is allowed to carry. */
      scope: Scope;
      /** What the file held when that pass was done. */
      holds: Synced['holds'] | null;
    };

/** Everything the sync controls need, so one can be handed to a component. */
export interface FolderSyncControls {
  state: SyncState;
  /** Pick a folder. What it may carry is asked next, and nothing before that. */
  connect: () => Promise<void>;
  /** Ask again for a permission that has lapsed. Browsers only. */
  reconnect: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** One pass, now. */
  now: () => Promise<void>;
  /** Say what the folder carries, the first time or again, and act on it. */
  carry: (scope: Scope) => Promise<void>;
}

/**
 * `store` is null until the library knows where it reads from, and stays null
 * where the extension here is too old to be synced. No pass runs without one:
 * the store that was given here unconditionally was the page's own, and on
 * every machine with the extension installed that one is empty.
 */
export function useFolderSync(
  folders: FolderSource,
  store: SyncStore | null,
): FolderSyncControls {
  const [state, setState] = useState<SyncState>(
    folders.canPick() ? { kind: 'off' } : { kind: 'unsupported' },
  );
  const chosen = useRef<Chosen | null>(null);
  const scope = useRef<Scope | null>(null);
  /** Picked just now, so nothing of this machine's is in it to take out. */
  const fresh = useRef(false);
  // One pass at a time: two overlapping passes would each write what the
  // other had not read yet.
  const running = useRef(false);

  const pass = useCallback(async () => {
    const folder = chosen.current;
    const carrying = scope.current;
    if (!store || !folder || !carrying || running.current) return;
    running.current = true;
    setState((current) => (current.kind === 'on' ? { ...current, busy: true } : current));
    try {
      const { holds } = await syncOnce(folder.folder, store, carrying);
      // Disconnected, or pointed somewhere else, while this was running.
      if (chosen.current !== folder) return;
      if (scope.current === carrying && carrying.kind === 'spaces' && carrying.leaving) {
        // Taken out, once. Anything that turns up there again was put there by
        // somebody else, and stays.
        scope.current = { kind: 'spaces', origins: carrying.origins };
        await folders.setScope(scope.current);
      }
      setState({
        kind: 'on',
        name: folder.name,
        at: Date.now(),
        busy: false,
        trouble: null,
        scope: scope.current ?? carrying,
        holds,
      });
    } catch (error) {
      if (chosen.current !== folder) return;
      if (!(await folders.ready().catch(() => true))) {
        setState({ kind: 'needs-permission', name: folder.name });
        return;
      }
      const trouble =
        error instanceof Error && error.message ? error.message : 'That folder could not be read.';
      setState((current) =>
        current.kind === 'on' ? { ...current, busy: false, trouble } : current,
      );
    } finally {
      running.current = false;
    }
  }, [folders, store]);

  /** A folder is here and may be used: run, or ask what it may carry. */
  const settle = useCallback(
    async (folder: Chosen) => {
      chosen.current = folder;
      scope.current = await folders.scope();
      if (!scope.current) {
        setState({ kind: 'needs-choice', name: folder.name });
        return;
      }
      setState({
        kind: 'on',
        name: folder.name,
        at: null,
        busy: false,
        trouble: null,
        scope: scope.current,
        holds: null,
      });
    },
    [folders],
  );

  // Pick the folder back up on load, but never ask for permission without a
  // click, the browser refuses, and a silent refusal reads as a bug.
  useEffect(() => {
    if (!folders.canPick()) return;
    void (async () => {
      const name = await folders.savedName();
      if (!name) return;
      const folder = (await folders.ready()) ? await folders.saved() : null;
      if (folder) await settle(folder);
      else setState({ kind: 'needs-permission', name });
    })();
  }, [folders, settle]);

  // One pass as soon as there is a folder and a library to put in it, whichever
  // of them turns up second, and then one every so often.
  useEffect(() => {
    if (state.kind !== 'on') return;
    void pass();
    const timer = window.setInterval(() => void pass(), EVERY);
    return () => window.clearInterval(timer);
  }, [state.kind, pass]);

  const connect = useCallback(async () => {
    const folder = await folders.pick();
    if (!folder) return;
    fresh.current = true;
    await settle(folder);
  }, [folders, settle]);

  const reconnect = useCallback(async () => {
    const folder = await folders.saved(true);
    if (folder) await settle(folder);
  }, [folders, settle]);

  const carry = useCallback(
    async (wanted: Scope) => {
      const folder = chosen.current;
      if (!folder || !store) return;
      const next =
        fresh.current && !scope.current
          ? wanted
          : narrowed(scope.current, wanted, (await store.spaces()).map(originOf));
      fresh.current = false;
      scope.current = next;
      await folders.setScope(next);
      setState((current) =>
        current.kind === 'on'
          ? { ...current, scope: next }
          : {
              kind: 'on',
              name: folder.name,
              at: null,
              busy: false,
              trouble: null,
              scope: next,
              holds: null,
            },
      );
      await pass();
    },
    [folders, pass, store],
  );

  const disconnect = useCallback(async () => {
    chosen.current = null;
    scope.current = null;
    await folders.forget();
    setState({ kind: 'off' });
  }, [folders]);

  return { state, connect, reconnect, disconnect, now: pass, carry };
}

export { EVERYTHING };
