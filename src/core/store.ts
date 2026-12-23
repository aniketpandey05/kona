import { browser, storage } from '#imports';
import { refiled } from '../adapters';
import { deletedAt, mergeGone, outlives, prune, withoutGone, type Gone } from './gone';
import { isPicture } from './markShape';
import { mergeSpace } from './spaceShare';
import type { SyncStore } from './sync';
// Aliased: six functions here take a `pageId` parameter, which would
// otherwise shadow this import inside them. One of them calls it.
import { pageId as pageIdFor } from './pageUrl';
import { graveOf, originOf, type Space } from './spaces';
import { imageKey } from './image';
import { paged, type AsStored, type Mark, type SiteId } from './types';

// Prototype storage: one array per conversation in chrome.storage.local.
// If the library ever gets slow, this is what moves to IndexedDB.
const MARKS_PREFIX = 'marks:';
const marksKey = (site: SiteId, pageId: string) =>
  `local:${MARKS_PREFIX}${site}:${pageId}` as const;

// Every write reads, changes and rewrites a whole array, so writes run one at a time;
// otherwise a quick color change right after creating a highlight could be lost.
let writeQueue: Promise<unknown> = Promise.resolve();
function serialized<T>(write: () => Promise<T>): Promise<T> {
  const alone = () => acrossTabs(write);
  const result = writeQueue.then(alone, alone);
  writeQueue = result.catch(() => undefined);
  return result;
}

/**
 * The same queue, for two tabs open on one page.
 *
 * Each tab has a queue of its own and neither knows of the other, so two
 * saves at the same moment read the same list and the second writes over the
 * first. The browser has a lock for this, shared by every page of one site.
 *
 * **And shared with the page itself**, which is why nothing here depends on
 * getting it. A page that takes the name and never lets go costs a save this
 * long and no more, and one that takes it away half way through gets the
 * write that was already running, not a second one. Saving what somebody
 * marked comes first; the lock is only ever a kindness to the other tab.
 *
 * It reaches no further than the site: the library, and Kona's own
 * background, save from somewhere else.
 */
const PATIENCE_MS = 500;
async function acrossTabs<T>(write: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  let running: Promise<T> | undefined;
  const once = () => (running ??= write());
  if (!locks) return once();

  const waiting = new AbortController();
  const timer = setTimeout(() => waiting.abort(), PATIENCE_MS);
  try {
    await locks.request('kona:library', { signal: waiting.signal }, () => {
      clearTimeout(timer);
      return once();
    });
  } catch {
    // Not given in time, taken away, or the write itself failed. The line
    // below tells the three apart: it starts a write that never started, and
    // otherwise waits for the one that did, failure included.
  } finally {
    clearTimeout(timer);
  }
  return once();
}

/**
 * The stored highlights, page by page, under the key each page has.
 *
 * Every kept picture sits in this storage too and is most of its weight, so
 * reading all of it to find the words meant tens of megabytes for a library
 * with a hundred charts in it. Where the browser can name its keys, only the
 * highlights are read. Where it cannot, which is anything before Chrome 130,
 * this is what it always was.
 */
async function storedPages(): Promise<Array<[string, AsStored[]]>> {
  const area = browser.storage.local as typeof browser.storage.local & {
    getKeys?: () => Promise<string[]>;
  };
  let wanted: string[] | null = null;
  try {
    const keys = await area.getKeys?.();
    wanted = keys?.filter((key) => key.startsWith(MARKS_PREFIX)) ?? null;
  } catch {
    // Named and not working is the same as not there.
  }
  const found: Record<string, unknown> =
    wanted === null ? await area.get(null) : wanted.length > 0 ? await area.get(wanted) : {};
  return Object.entries(found).filter(
    (entry): entry is [string, AsStored[]] =>
      entry[0].startsWith(MARKS_PREFIX) && Array.isArray(entry[1]),
  );
}

export async function loadMarks(site: SiteId, pageId: string): Promise<Mark[]> {
  // One of the two doors into this device's library. A highlight written
  // before the rename arrives wearing `conversationId`, and `paged` is where
  // it stops being that (types.ts).
  return ((await storage.getItem<AsStored[]>(marksKey(site, pageId))) ?? []).map(paged);
}

/** Every highlight from every chat, for the library and its search. */
export async function loadAllMarks(): Promise<Mark[]> {
  return (await storedPages()).flatMap(([, marks]) => marks.map(paged));
}

/**
 * Where a highlight belongs now, when that is not where it says it is.
 *
 * Two things have moved. Page identity used to include the whole query string,
 * so arriving at an article from Twitter and from a search result filed
 * highlights under two addresses and neither of them under the plain one. And
 * the first things anybody kept in a chat were filed as an ordinary page
 * (`refiled`). The same object comes back where nothing has moved.
 */
function whereItBelongs(mark: Mark): Mark {
  if (mark.site !== 'web') return mark;
  const chat = refiled(mark);
  if (chat !== mark) return chat;
  try {
    const pageId = pageIdFor(new URL(mark.pageId));
    return pageId === mark.pageId ? mark : paged({ ...mark, pageId });
  } catch {
    // Not a URL, so nothing can be said about where it should live.
    return mark;
  }
}

/**
 * Brings together highlights that were filed under the same page twice.
 *
 * Those highlights were never lost, only unreachable. This walks what is
 * already saved, works out where each one belongs now, and moves it, keeping
 * whichever copy of a highlight was edited last. It is safe to run more than
 * once: one that is already where it belongs is left alone.
 *
 * Only `web` keys can move. The chat adapters build an id out of the path.
 *
 * Returns how many pages were cleared out of the way.
 */
export function mergeDuplicatePages(): Promise<number> {
  return serialized(async () => {
    let moved = 0;
    for (const [key, stored] of await storedPages()) {
      if (!key.startsWith(`${MARKS_PREFIX}web:`)) continue;
      const was = key.slice(`${MARKS_PREFIX}web:`.length);

      const staying: Mark[] = [];
      const going = new Map<string, Mark[]>();
      for (const each of stored) {
        // By the key and not by what the highlight says, since the key is what
        // a page looks under.
        const mark = whereItBelongs(paged({ ...each, pageId: was }));
        if (mark.site === 'web' && mark.pageId === was) staying.push(mark);
        else {
          const to = marksKey(mark.site, mark.pageId);
          going.set(to, [...(going.get(to) ?? []), mark]);
        }
      }
      if (going.size === 0) continue;

      for (const marks of going.values()) {
        const { site, pageId } = marks[0]!;
        const merged = new Map((await loadMarks(site, pageId)).map((m) => [m.id, m]));
        for (const mark of marks) {
          const current = merged.get(mark.id);
          if (!current || (mark.updatedAt ?? 0) > (current.updatedAt ?? 0)) {
            merged.set(mark.id, mark);
          }
        }
        await storage.setItem(marksKey(site, pageId), [...merged.values()]);
      }
      if (staying.length > 0) await storage.setItem(marksKey('web', was), staying);
      else await storage.removeItem(marksKey('web', was));
      moved++;
    }
    return moved;
  });
}

export function upsertMark(incoming: Mark): Promise<void> {
  // Through `paged` on the way in as well as on the way out, so a highlight
  // made here carries the old names too and an older Kona reading this
  // device's storage, or being handed one over the bridge, still works.
  const mark = paged(incoming);
  return serialized(async () => {
    const marks = await loadMarks(mark.site, mark.pageId);
    const next = marks.some((m) => m.id === mark.id)
      ? marks.map((m) => (m.id === mark.id ? mark : m))
      : [...marks, mark];
    await storage.setItem(marksKey(mark.site, mark.pageId), next);
  });
}

/**
 * Deletes a highlight, and writes down that it was.
 *
 * `at` is for a deletion made somewhere else and heard of here: it has to be
 * remembered at the time it was made, or hearing of it late would make it look
 * newer than an edit somebody made in between.
 */
export function removeMark(
  site: SiteId,
  pageId: string,
  id: string,
  at = Date.now(),
): Promise<void> {
  return serialized(async () => {
    const marks = await loadMarks(site, pageId);
    const going = marks.find((m) => m.id === id);
    await storage.setItem(
      marksKey(site, pageId),
      marks.filter((m) => m.id !== id),
    );
    // A kept picture goes with the highlight that held it (18). Nothing else
    // points at those bytes, so leaving them would be a megabyte nobody can
    // reach and nobody can clear.
    if (going?.image?.kept) await storage.removeItem(imageKey(id));
    // Written down, or the next sync hands it back from the folder (gone.ts).
    await writeGone(id, at);
  });
}

/**
 * Brings back a highlight that was deleted: Undo, in the panel.
 *
 * Saving it again is not enough. The deletion is written down, and the folder
 * may already have carried it to another machine, so the next pass would
 * delete it a second time. So the record goes, and the highlight says it was
 * touched just now, which is true and is what beats the copy of the record
 * the folder still holds (21).
 *
 * The picture has to be handed back too, where there was one: deleting a
 * highlight deletes its bytes. Returns the highlight as it was saved, for
 * whoever is holding the copy with the old time on it.
 */
export function restoreMark(incoming: Mark, picture?: string | null): Promise<Mark> {
  return serialized(async () => {
    const gone = await loadGone();
    const mark = paged(broughtBack(incoming, gone));
    const marks = (await loadMarks(mark.site, mark.pageId)).filter((m) => m.id !== mark.id);
    await storage.setItem(marksKey(mark.site, mark.pageId), [...marks, mark]);
    if (picture) await storage.setItem(imageKey(mark.id), picture);
    await storage.setItem(GONE_KEY, withoutGone(gone, [mark.id]));
    return mark;
  });
}

/** Touched now, and never earlier than the deletion it has to beat. */
function broughtBack(mark: Mark, gone: readonly Gone[]): Mark {
  return { ...mark, updatedAt: Math.max(Date.now(), deletedAt(gone, mark.id) ?? 0) };
}

/** Saves the user's order for a chat in one write, so positions can't get out of step. */
export function saveOrder(site: SiteId, pageId: string, orderedIds: string[]): Promise<void> {
  return serialized(async () => {
    const position = new Map(orderedIds.map((id, index) => [id, index]));
    const marks = await loadMarks(site, pageId);
    await storage.setItem(
      marksKey(site, pageId),
      marks.map((m) => ({ ...m, order: position.get(m.id) ?? m.order })),
    );
  });
}

/**
 * Adds highlights from a backup file, keeping whichever copy was changed last.
 *
 * One that was deleted here comes back for good, the way Undo brings one back:
 * reading a file in is somebody asking for what is in it. Only that one has
 * its time moved. Everything else keeps the time it had, or a restore would
 * make an old copy look newer than the one on your other machine.
 */
export function importMarks(
  incoming: readonly Mark[],
): Promise<{ added: number; updated: number }> {
  return takeIn(incoming, true);
}

/**
 * Highlights from somewhere else, many at once, into the pages they belong on.
 *
 * By id across the whole library rather than page by page. The same highlight
 * can be filed under a different page here than where it came from, and adding
 * it there would leave two of it. A chat highlight that was filed as an
 * ordinary page goes under the chat (`whereItBelongs`), and where an older
 * Kona left one under both, the copy that is written is the only one left.
 */
function takeIn(
  incoming: readonly Mark[],
  asked: boolean,
): Promise<{ added: number; updated: number }> {
  return serialized(async () => {
    const pages = new Map<string, Mark[]>();
    const homes = new Map<string, Set<string>>();
    for (const [key, stored] of await storedPages()) {
      pages.set(`local:${key}`, stored.map(paged));
      for (const mark of stored) {
        homes.set(mark.id, (homes.get(mark.id) ?? new Set()).add(`local:${key}`));
      }
    }
    const gone = await loadGone();
    const touched = new Set<string>();
    const back: string[] = [];
    let added = 0;
    let updated = 0;

    for (const each of incoming) {
      let mark = paged(whereItBelongs(each));
      const held = [...(homes.get(mark.id) ?? [])];
      const current = held
        .flatMap((key) => pages.get(key)!.filter((m) => m.id === mark.id))
        .reduce<Mark | undefined>(
          (newest, m) => (!newest || (m.updatedAt ?? 0) > (newest.updatedAt ?? 0) ? m : newest),
          undefined,
        );
      if (!current && deletedAt(gone, mark.id) !== undefined) {
        // Deleted since the folder was read, so it is not handed back.
        if (!asked && outlives(deletedAt(gone, mark.id), mark.updatedAt)) continue;
        if (asked) {
          mark = broughtBack(mark, gone);
          back.push(mark.id);
        }
      }
      if (current && (mark.updatedAt ?? 0) <= (current.updatedAt ?? 0)) continue;

      const key = marksKey(mark.site, mark.pageId);
      for (const was of held) {
        if (was === key) continue;
        pages.set(was, pages.get(was)!.filter((m) => m.id !== mark.id));
        touched.add(was);
      }
      const page = pages.get(key) ?? [];
      // In its old place where it was on this page already, and once.
      const first = page.findIndex((m) => m.id === mark.id);
      pages.set(
        key,
        first === -1
          ? [...page, mark]
          : page.flatMap((m, i) => (m.id !== mark.id ? [m] : i === first ? [mark] : [])),
      );
      touched.add(key);
      homes.set(mark.id, new Set([key]));
      if (current) updated++;
      else added++;
    }

    // Together, because a library is hundreds of pages and each of these is a
    // trip out of this script and back.
    await Promise.all(
      [...touched].map((key) => {
        const marks = pages.get(key)!;
        return marks.length > 0
          ? storage.setItem(key as `local:${string}`, marks)
          : storage.removeItem(key as `local:${string}`);
      }),
    );
    if (back.length > 0) await storage.setItem(GONE_KEY, withoutGone(gone, back));
    return { added, updated };
  });
}

/**
 * Keeps the picture that came with a restored highlight (18).
 *
 * Checked here as well as where the file was read, because this is the last
 * place before it is stored and drawn. One already here is left alone: it is
 * the same picture, and the file is the older of the two.
 */
export function savePicture(markId: string, data: string): Promise<void> {
  return serialized(async () => {
    if (!isPicture(data)) throw new Error('That is not a picture Kona can keep.');
    if (!(await storage.getItem<string>(imageKey(markId)))) {
      await storage.setItem(imageKey(markId), data);
    }
  });
}

/** Keeps other tabs showing the same chat in sync. */
export function watchMarks(
  site: SiteId,
  pageId: string,
  onChange: (marks: Mark[]) => void,
): () => void {
  return storage.watch<Mark[]>(marksKey(site, pageId), (marks) => onChange(marks ?? []));
}

/** Keeps the library in sync with highlights made or deleted in any chat. */
export function watchAllMarks(onChange: () => void): () => void {
  const listener = (changes: Record<string, unknown>, area: string) => {
    if (area === 'local' && Object.keys(changes).some((key) => key.startsWith(MARKS_PREFIX))) {
      onChange();
    }
  };
  browser.storage.onChanged.addListener(listener);
  return () => browser.storage.onChanged.removeListener(listener);
}

// ---- spaces ----

// There are a handful of spaces, not thousands, so one array under one key is
// enough, and it keeps a space's parts from ever being written out of step.
const SPACES_KEY = 'local:spaces' as const;

export async function loadSpaces(): Promise<Space[]> {
  const spaces = (await storage.getItem<Space[]>(SPACES_KEY)) ?? [];
  return [...spaces].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Writes a space, adding it if it is new. */
export function saveSpace(space: Space): Promise<void> {
  return serialized(async () => {
    const spaces = (await storage.getItem<Space[]>(SPACES_KEY)) ?? [];
    const next = spaces.some((entry) => entry.id === space.id)
      ? spaces.map((entry) => (entry.id === space.id ? space : entry))
      : [...spaces, space];
    await storage.setItem(SPACES_KEY, next);
  });
}

/**
 * One edit to a space, made to the copy that is stored when its turn comes.
 *
 * Reading a space, changing it and saving it whole is three steps, and two
 * highlights filed at once both read the same one: the second save took the
 * first highlight out again. Says what it holds now, or null where there is no
 * such space any more.
 */
export function changeSpace(id: string, change: (space: Space) => Space): Promise<Space | null> {
  return serialized(async () => {
    const spaces = (await storage.getItem<Space[]>(SPACES_KEY)) ?? [];
    const now = spaces.find((space) => space.id === id);
    if (!now) return null;
    const next = change(now);
    if (next !== now) {
      await storage.setItem(
        SPACES_KEY,
        spaces.map((space) => (space.id === id ? next : space)),
      );
    }
    return next;
  });
}

export function removeSpace(id: string, at = Date.now()): Promise<void> {
  return serialized(async () => {
    const spaces = (await storage.getItem<Space[]>(SPACES_KEY)) ?? [];
    const going = spaces.find((space) => space.id === id);
    if (!going) return;
    await storage.setItem(
      SPACES_KEY,
      spaces.filter((space) => space.id !== id),
    );
    // Written down for the same reason a highlight is: a folder still has it,
    // and would hand it back a few seconds later (sync.ts).
    await writeGone(graveOf(going), at);
  });
}

/**
 * Spaces from somewhere else, joined to the copies that are here.
 *
 * Joined rather than written over: the one unrecoverable mistake would be
 * putting an older copy over a space somebody has been using. `mergeSpace`
 * takes whatever either copy has and lets the later change decide where they
 * differ, so it can only be added to by this. Done here, inside the queue, so
 * it joins the copy that is stored now rather than the one somebody read.
 */
function takeInSpaces(
  incoming: readonly Space[],
  asked: boolean,
): Promise<{ added: number; updated: number }> {
  return serialized(async () => {
    const spaces = (await storage.getItem<Space[]>(SPACES_KEY)) ?? [];
    const gone = asked ? await loadGone() : [];
    let added = 0;
    let updated = 0;
    for (const space of incoming) {
      const at = spaces.findIndex((each) => originOf(each) === originOf(space));
      if (at === -1) {
        // One deleted here and asked back says it was touched now, which is
        // what beats the record of deleting it that a folder may still hold.
        const deleted = deletedAt(gone, graveOf(space));
        spaces.push(
          deleted === undefined
            ? space
            : { ...space, updatedAt: Math.max(Date.now(), deleted, space.updatedAt) },
        );
        added++;
        continue;
      }
      const merged = mergeSpace(spaces[at]!, space);
      if (JSON.stringify(merged) === JSON.stringify(spaces[at])) continue;
      spaces[at] = merged;
      updated++;
    }
    if (added + updated > 0) await storage.setItem(SPACES_KEY, spaces);
    if (asked) {
      const kept = withoutGone(gone, incoming.map(graveOf));
      if (kept.length < gone.length) await storage.setItem(GONE_KEY, kept);
    }
    return { added, updated };
  });
}

/** Spaces out of a backup. One that was deleted here comes back for good. */
export function importSpaces(
  incoming: readonly Space[],
): Promise<{ added: number; updated: number }> {
  return takeInSpaces(incoming, true);
}

/**
 * The library, as the folder sync is allowed to see it: read both lists, and
 * take things in to either. Here rather than in `sync.ts` so that the engine
 * stays free of WXT and can be tested against a store that is only a variable.
 * The library page reaches this one over the bridge.
 */
export const syncStore: SyncStore = {
  marks: () => loadAllMarks(),
  spaces: () => loadSpaces(),
  saveMark: async (mark) => void (await takeIn([mark], false)),
  saveMarks: async (marks) => void (await takeIn(marks, false)),
  saveSpace: async (space) => void (await takeInSpaces([space], false)),
  removeSpace: (id, at) => removeSpace(id, at),
  deleted: () => loadGone(),
  // The engine knows an id; this store is keyed by the page a highlight is on,
  // so the mark has to be found before it can be taken out.
  removeMark: async (id, at) => {
    const mark = (await loadAllMarks()).find((one) => one.id === id);
    if (mark) await removeMark(mark.site, mark.pageId, id, at);
    else await rememberGone(id, at);
  },
};

const GONE_KEY = 'local:gone' as const;

/** What this device has deleted, forgetting what is too old to matter (gone.ts). */
export async function loadGone(now = Date.now()): Promise<Gone[]> {
  return prune((await storage.getItem<Gone[]>(GONE_KEY)) ?? [], now);
}

/**
 * Write down that a highlight was deleted.
 *
 * Every delete path goes through here, because a deletion nobody wrote down
 * is one the next sync hands straight back.
 */
export function rememberGone(id: string, at = Date.now()): Promise<void> {
  return serialized(() => writeGone(id, at));
}

/** The same, for a write that already has the queue. */
async function writeGone(id: string, at: number): Promise<void> {
  await storage.setItem(GONE_KEY, mergeGone(await loadGone(), [{ id, at }]));
}

/** Keeps another tab's view of the spaces in step with this one. */
export function watchSpaces(onChange: (spaces: Space[]) => void): () => void {
  return storage.watch<Space[]>(SPACES_KEY, (spaces) =>
    onChange([...(spaces ?? [])].sort((a, b) => b.updatedAt - a.updatedAt)),
  );
}
