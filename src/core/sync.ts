/**
 * Keeping two copies of a library in step through a folder.
 *
 * Sync normally means a server: ours, holding your highlights, with an
 * account on each end. That is what Pro and Team were written down as, and it
 * is the part of both that would undo the thing Kona promises; that nothing
 * leaves your computer.
 *
 * It does not have to mean that. Nearly everybody already runs a sync client:
 * Drive, Dropbox, iCloud, OneDrive, Syncthing. Point Kona at a folder one of
 * those already keeps in step and the problem is solved by something the user
 * already trusts, already pays for, and can already see. Kona makes no network
 * request; it writes a file.
 *
 * The same mechanism answers two different wants, which is why it is one
 * thing and not two:
 *
 * - **Your own folder** keeps your own devices in step. That is Pro's sync.
 * - **A folder shared with somebody** keeps a space in step with them, with no
 *   file to send and replies arriving on their own. That is most of Team's
 *   shared space.
 *
 * Which makes what goes into the folder the whole safety question, because
 * everybody it is shared with can read all of it. So a folder has a **scope**:
 * a folder of your own carries everything, and a folder you share carries only
 * the spaces you put in it, and only the passages those spaces actually cite.
 * Nothing else of yours is written there, ever. Without a server to hold a
 * permission, that is the one that matters, what somebody else can see.
 *
 * What it does not do, stated here so nobody has to find out: it is as fast as
 * the sync client is, which is seconds rather than instant; there is no
 * presence and no cursors; taking access away again is the sharing folder's
 * job and not Kona's; and it does not carry kept pictures, which are most of
 * the weight of a library and would be rewritten whole on every change.
 *
 * What it does about deleting, since an absence looks exactly like a copy that
 * has not caught up: a highlight you deleted is written down and carried
 * (`gone.ts`), so is a highlight taken out of a space, and both lose to a
 * later change (21). A space you deleted is written down the same way, and in
 * a folder of your own it goes from your other machines too, unless one of
 * them changed it after you deleted it. In a folder you share it goes from
 * yours only: it holds what other people concluded, and your deleting your
 * copy is not a decision about theirs.
 */

import { createBackup, readBackup, type Restored } from './backup';
import { deletedAt, mergeGone, outlives, type Gone } from './gone';
import { readMarks } from './markShape';
import { cleanSpace, mergeSpace, spaceSignature } from './spaceShare';
import { graveOf, originOf, type Space } from './spaces';
import type { Mark } from './types';

/** The one file, in whatever folder the user pointed at. */
export const SYNC_FILE = 'kona-library.json';

/**
 * Somewhere a file can be read from and written to. Kept this narrow so the
 * engine can be tested against a folder that is only a variable, and so the
 * same engine works against anything else that can hold a file later.
 */
export interface Folder {
  /**
   * Null means there is no file yet, and nothing else does. A file that could
   * not be read has to throw: whatever comes back from here as *nothing* is
   * about to be written over.
   */
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
}

/** A folder somebody has chosen, and what to call it on screen. */
export interface Chosen {
  /** The folder's own name, which is how the person recognises it. */
  name: string;
  folder: Folder;
}

/**
 * Where a folder comes from, and how it is remembered between runs.
 *
 * A browser and a desktop app answer this completely differently, one has a
 * directory handle and a permission that expires, the other has a path and no
 * permission at all, and neither answer belongs in the engine. So the engine
 * takes one of these and asks it, which is also what lets the same sync UI
 * run in the extension, the phone app and the desktop app without three
 * copies of it.
 */
export interface FolderSource {
  /** Whether this platform can hold a folder at all. */
  canPick(): boolean;
  /** Ask for one. In a browser this must come from a click. */
  pick(): Promise<Chosen | null>;
  /**
   * The folder from last time, if it is still ours to write to. `ask` is for
   * the case where the person has just clicked, since a browser will not
   * re-grant permission on its own.
   */
  saved(ask?: boolean): Promise<Chosen | null>;
  /** What we remember calling it, whether or not it can be written to yet. */
  savedName(): Promise<string | null>;
  /** Whether the saved folder can be written to right now without asking. */
  ready(): Promise<boolean>;
  forget(): Promise<void>;
  /**
   * What the person chose this folder should carry, or null where they have
   * never been asked.
   *
   * Null and not *everything*. A folder connected before 1.8 was never asked,
   * and what it was left holding was an empty file, so reading the silence as
   * *everything* would turn that into the whole library being written
   * somewhere that may well be shared.
   */
  scope(): Promise<Scope | null>;
  setScope(scope: Scope): Promise<void>;
}

/** What the engine is allowed to do to the library it is syncing. */
export interface SyncStore {
  marks(): Promise<Mark[]>;
  spaces(): Promise<Space[]>;
  /**
   * Take in a copy from the folder. Never over a newer one: somebody may have
   * changed theirs since this pass read it.
   */
  saveMark(mark: Mark): Promise<void>;
  /** The same for many at once, where each one costs a trip to a store. */
  saveMarks?(marks: readonly Mark[]): Promise<void>;
  saveSpace(space: Space): Promise<void>;
  /** Highlights this side has deleted, and when. */
  deleted(): Promise<Gone[]>;
  /**
   * Delete a highlight the other side deleted first, and remember having done
   * it, so the deletion carries on to the next folder rather than stopping
   * here.
   */
  removeMark(id: string, at: number): Promise<void>;
  /**
   * The same for a space, by its id here. Optional, because a library that
   * cannot do it should keep the space rather than fail the whole pass.
   */
  removeSpace?(id: string, at: number): Promise<void>;
}

/**
 * What this folder is allowed to carry.
 *
 * `everything` is a folder of your own, keeping one of your machines in step
 * with another. `spaces` is a folder you share: only these spaces go into it,
 * and only the passages they cite go with them.
 */
export type Scope =
  | { kind: 'everything' }
  | {
      kind: 'spaces';
      origins: readonly string[];
      /**
       * Spaces that were going into this folder and no longer are, until one
       * pass has taken them out again. Whatever is in the file normally stays,
       * since it may be somebody else's, so without this a space you unticked
       * would sit there being read while the screen said it was not carried.
       */
      leaving?: readonly string[];
    };

export const EVERYTHING: Scope = { kind: 'everything' };

/** What was written down about a folder, if it can still be read as a scope. */
export function asScope(value: unknown): Scope | null {
  const raw = value as { kind?: unknown; origins?: unknown; leaving?: unknown } | null | undefined;
  if (raw?.kind === 'everything') return EVERYTHING;
  if (raw?.kind !== 'spaces' || !Array.isArray(raw.origins)) return null;
  const words = (each: unknown): each is string => typeof each === 'string';
  return {
    kind: 'spaces',
    origins: raw.origins.filter(words),
    ...(Array.isArray(raw.leaving) ? { leaving: raw.leaving.filter(words) } : {}),
  };
}

/**
 * What changes when somebody says a folder should carry less than it did.
 *
 * `held` is every space on this machine, which is what a folder that carried
 * everything was given.
 */
export function narrowed(before: Scope | null, wanted: Scope, held: readonly string[]): Scope {
  if (wanted.kind === 'everything') return EVERYTHING;
  const had =
    before?.kind === 'spaces' ? [...before.origins, ...(before.leaving ?? [])] : [...held];
  const keep = new Set(wanted.origins);
  const leaving = [...new Set(had)].filter((origin) => !keep.has(origin));
  // Carried everything before: there may be highlights in the file that are in
  // no space at all, and an empty list is what says they go too.
  return leaving.length > 0 || before?.kind !== 'spaces'
    ? { kind: 'spaces', origins: [...wanted.origins], leaving }
    : { kind: 'spaces', origins: [...wanted.origins] };
}

/**
 * What to say when there is a file and it would not be read. The second half
 * is the part that matters to somebody whose only copy it is.
 */
export const UNREADABLE =
  'The file in that folder could not be read, so nothing was written to it.';

export interface Synced {
  /** Highlights that were not here before. */
  added: number;
  /** Highlights the other side had a newer copy of. */
  updated: number;
  /** Highlights the other side had deleted since this side last saw them. */
  removed: number;
  /** Spaces that were not here before. */
  spacesAdded: number;
  /** Spaces that were here and gained something. */
  spacesMerged: number;
  /** Spaces deleted on another of your machines. */
  spacesRemoved: number;
  /** Whether this side had anything the folder did not. */
  wrote: boolean;
  /**
   * What the file holds now. Said beside the time it ran, because a fresh time
   * on an empty file is how nobody noticed that it was one.
   */
  holds: { marks: number; spaces: number };
}

const nothing = (): Synced => ({
  added: 0,
  updated: 0,
  removed: 0,
  spacesAdded: 0,
  spacesMerged: 0,
  spacesRemoved: 0,
  wrote: false,
  holds: { marks: 0, spaces: 0 },
});

/**
 * What a library amounts to, for the purpose of deciding whether it has
 * changed. Highlights by id and the time each was last touched, spaces by what
 * is in them, in a fixed order, and the same on both sides for the same
 * content.
 *
 * Comparing the whole file would not work: it carries the moment it was
 * written, so two sides in perfect agreement would each see a difference,
 * write, and set the other writing again, forever.
 */
function signature(
  marks: readonly Mark[],
  spaces: readonly Space[],
  gone: readonly Gone[] = [],
): string {
  // Tombstones count towards it too. A pass that learned of a deletion and
  // nothing else changes no highlight and no space, so without this the file
  // would not be rewritten and the deletion would never reach anybody else.
  return [
    marks.map((mark) => `${mark.id}:${mark.updatedAt}`),
    spaces.map(spaceSignature),
    gone.map((one) => `${one.id}:${one.at}`),
  ]
    .map((entries) => entries.sort().join(','))
    .join('|');
}

/**
 * Read with the same validation a backup gets, because a file in a shared
 * folder is exactly as trustworthy as one somebody emailed.
 *
 * An empty one is refused along with a broken one. A drive that has not
 * finished downloading hands over nothing, or half of something, and taking
 * either for a folder with no library in it would write over the only copy.
 */
function readFolderFile(text: string | null): Restored | null {
  if (text === null) return null;
  try {
    return readBackup(text, true);
  } catch {
    throw new Error(
      'The file in that folder is not readable as a Kona backup, so nothing was written over it.',
    );
  }
}

/** What this side holds, kept up to date as a pass takes things in. */
interface Here {
  marks: Map<string, Mark>;
  /** By local id. */
  spaces: Map<string, Space>;
  gone: Gone[];
}

/**
 * One pass: take whatever the folder has, and leave it whatever we have.
 *
 * Both sides run this against the same file, so both converge on the union of
 * the two, and once they agree, neither writes, which is what stops them
 * talking past each other forever.
 */
export async function syncOnce(
  folder: Folder,
  store: SyncStore,
  scope: Scope = EVERYTHING,
  now = Date.now(),
): Promise<Synced> {
  const incoming = readFolderFile(await folder.read());
  const found = nothing();

  // Read once and kept in step below, because with the extension installed
  // each of these is the whole library crossing from one script to another.
  const here: Here = {
    marks: new Map(readMarks(await store.marks()).map((mark) => [mark.id, mark])),
    spaces: new Map((await store.spaces()).map((space) => [space.id, space])),
    gone: await store.deleted(),
  };

  if (incoming) {
    const take: Mark[] = [];
    for (const mark of incoming.marks) {
      const current = here.marks.get(mark.id);
      // Deleted here, after the copy in the folder was written. Without this
      // the next two branches hand it straight back, which is the whole defect
      // tombstones exist for: an absence is not evidence of never having had
      // it, and the merge could not tell the two apart.
      if (outlives(deletedAt(here.gone, mark.id), mark.updatedAt)) continue;
      if (current && mark.updatedAt <= current.updatedAt) continue;
      if (current) found.updated += 1;
      else found.added += 1;
      take.push(mark);
      here.marks.set(mark.id, mark);
    }
    if (take.length > 0 && store.saveMarks) await store.saveMarks(take);
    else for (const mark of take) await store.saveMark(mark);

    // And the other direction: deleted there, and this side still has a copy
    // that has not been touched since. An edit made here after their deletion
    // keeps the highlight, because 21 settled on the latest change winning
    // rather than on deletion winning.
    for (const one of incoming.deleted) {
      const current = here.marks.get(one.id);
      if (!current || !outlives(one.at, current.updatedAt)) continue;
      await store.removeMark(one.id, one.at);
      here.marks.delete(one.id);
      found.removed += 1;
    }

    // A space deleted on another of your machines, and not changed here
    // since. Only from a folder of your own: in one you share, deleting is
    // each person's own business (the top of this file).
    if (scope.kind === 'everything' && store.removeSpace) {
      for (const one of incoming.deleted) {
        if (!one.id.startsWith('space:')) continue;
        const ours = [...here.spaces.values()].find((space) => graveOf(space) === one.id);
        if (!ours || !outlives(one.at, ours.updatedAt)) continue;
        await store.removeSpace(ours.id, one.at);
        here.spaces.delete(ours.id);
        here.gone = mergeGone(here.gone, [one], now);
        found.spacesRemoved += 1;
      }
    }

    const byOrigin = new Map([...here.spaces.values()].map((space) => [originOf(space), space.id]));
    for (const space of incoming.spaces) {
      const ours = here.spaces.get(byOrigin.get(originOf(space)) ?? '');
      if (!ours) {
        if (outlives(deletedAt(here.gone, graveOf(space)), space.updatedAt)) continue;
        await store.saveSpace(space);
        here.spaces.set(space.id, space);
        byOrigin.set(originOf(space), space.id);
        found.spacesAdded += 1;
        continue;
      }
      const merged = mergeSpace(ours, space);
      if (spaceSignature(merged) === spaceSignature(ours)) continue;
      await store.saveSpace(merged);
      here.spaces.set(merged.id, merged);
      found.spacesMerged += 1;
    }
  }

  const publish = toPublish(here, scope, incoming, now);
  found.holds = { marks: publish.marks.length, spaces: publish.spaces.length };

  // Compared as the other side will read it: a space naming a highlight that
  // is not in the file arrives without that name, and comparing it with the
  // name still on would find a difference on every pass.
  const ids = new Set(publish.marks.map((mark) => mark.id));
  const asRead = publish.spaces
    .map((space) => cleanSpace(space, ids))
    .filter((space): space is Space => !!space);
  const ours = signature(publish.marks, asRead, publish.deleted);
  const theirs = incoming ? signature(incoming.marks, incoming.spaces, incoming.deleted) : null;

  if (ours !== theirs) {
    // A backup file carried an identity once, and this was careful to write
    // null here, because the same folder may be one somebody shares with a
    // colleague and a signing key is not a thing to leave lying in it. There
    // is no identity to leave now, so the care is in the format rather than
    // in the caller.
    await folder.write(createBackup(publish.marks, publish.spaces, publish.deleted));
    found.wrote = true;
  }
  return found;
}

/**
 * Exactly what this pass should leave in the folder.
 *
 * Whatever is already in the file stays, because dropping a space on the
 * grounds that this machine is not sharing it would delete somebody else's
 * work. On top of that goes whatever the scope says this machine contributes.
 * Both sides work the same answer out from the same inputs, which is what
 * lets them agree and stop writing.
 */
function toPublish(
  here: Here,
  scope: Scope,
  incoming: Restored | null,
  now: number,
): { marks: Mark[]; spaces: Space[]; deleted: Gone[] } {
  const spaces = new Map<string, Space>();
  for (const space of incoming?.spaces ?? []) spaces.set(originOf(space), space);

  const marks = new Map<string, Mark>();
  let mine = here.gone.filter((one) => !one.id.startsWith('space:'));

  if (scope.kind === 'everything') {
    const own = [...here.spaces.values()];
    for (const space of own) spaces.delete(originOf(space));
    for (const [id, mark] of here.marks) marks.set(id, mark);
    // What is left over is a space this machine does not hold. One it deleted
    // goes, along with the record of deleting it, so your other machines let
    // it go too. Anything else, or one changed after the deletion, stays.
    const gone = mergeGone(here.gone, incoming?.deleted ?? [], now);
    const left = [...spaces.values()].filter(
      (space) => !outlives(deletedAt(gone, graveOf(space)), space.updatedAt),
    );
    const kept = [...own, ...left];
    return {
      marks: [...marks.values()],
      spaces: kept,
      deleted: stillGone(here.gone, incoming, marks, now, kept),
    };
  }

  const wanted = new Set(scope.origins);
  const leaving = new Set((scope.leaving ?? []).filter((origin) => !wanted.has(origin)));
  for (const origin of leaving) spaces.delete(origin);
  // The file's spaces first and mine second, so a space both sides hold ends
  // up being the merged copy this pass has just saved.
  for (const space of here.spaces.values()) {
    const origin = originOf(space);
    if (wanted.has(origin) || spaces.has(origin)) spaces.set(origin, space);
  }

  // Only the passages those spaces cite. The rest of the library is nobody
  // else's business, and this is the line that keeps it that way.
  const cited = new Set([...spaces.values()].flatMap((space) => space.markIds));
  for (const id of cited) {
    const mark = here.marks.get(id);
    if (mark) marks.set(id, mark);
  }

  // Cited by nothing in the file as it was found, so it was put there by a
  // machine that carries everything. It stays, in the copy that machine left:
  // taking it out would only have it put back, for ever, and putting this
  // machine's copy in would publish a note nobody chose to share.
  const citedThere = new Set((incoming?.spaces ?? []).flatMap((space) => space.markIds));
  if (!scope.leaving) {
    for (const mark of incoming?.marks ?? []) {
      if (!marks.has(mark.id) && !citedThere.has(mark.id)) marks.set(mark.id, mark);
    }
  }

  // Nor does the folder hear of a deletion that was none of its business. It
  // would only be an id and a time, and it is still yours.
  mine = mine.filter((one) => cited.has(one.id) || citedThere.has(one.id));
  return {
    marks: [...marks.values()],
    spaces: [...spaces.values()],
    deleted: stillGone(mine, incoming, marks, now),
  };
}

/**
 * Both sides' tombstones go back into the file, or a deletion would reach the
 * second machine and stop there, and a third would hand it back to both.
 *
 * Except one that has already lost to the copy sitting beside it: a highlight
 * brought back with Undo, or edited since. It decides nothing any more.
 */
function stillGone(
  mine: readonly Gone[],
  incoming: Restored | null,
  marks: ReadonlyMap<string, Mark>,
  now: number,
  spaces: readonly Space[] = [],
): Gone[] {
  const graves = new Map(spaces.map((space) => [graveOf(space), space]));
  return mergeGone(mine, incoming?.deleted ?? [], now).filter((one) => {
    const there = marks.get(one.id) ?? graves.get(one.id);
    return !there || outlives(one.at, there.updatedAt);
  });
}

/** Whether a pass actually changed anything on this side. */
export function changedHere(synced: Synced): boolean {
  return (
    synced.added +
      synced.updated +
      synced.removed +
      synced.spacesAdded +
      synced.spacesMerged +
      synced.spacesRemoved >
    0
  );
}

export interface ByHand {
  /** What the pass found and took. */
  synced: Synced;
  /**
   * The file as it should now be, or null when this side had nothing to add
   * and the one in the folder is already right.
   */
  give: string | null;
}

/**
 * The same pass, driven by hand, for the browsers that will not hold a folder.
 *
 * `showDirectoryPicker` is desktop Chromium and nothing else: Firefox and
 * Safari have not shipped it, and Chrome on Android does not offer it. That is
 * a platform fact and no amount of work here changes it, but it only stops
 * the *automatic* part. The file in the folder is an ordinary file, so anyone
 * can open it, take what is in it, and be handed back the version to put
 * where they got it.
 *
 * It is two taps instead of none, which is a real difference and a much
 * smaller one than being shut out of a workspace because of a browser. The
 * engine, the merge and the scope are all the same, so a colleague doing this
 * by hand and a colleague whose folder syncs itself are working on one file.
 */
export async function syncByHand(
  text: string | null,
  store: SyncStore,
  scope: Scope = EVERYTHING,
  now = Date.now(),
): Promise<ByHand> {
  let give: string | null = null;
  const folder: Folder = {
    read: async () => text,
    write: async (next) => {
      give = next;
    },
  };
  const synced = await syncOnce(folder, store, scope, now);
  return { synced, give };
}
