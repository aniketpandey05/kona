import {
  importIntoExtension,
  loadExtensionGone,
  loadExtensionMarks,
  loadExtensionImage,
  loadExtensionPens,
  loadExtensionSpaces,
  meetExtension,
  openInExtension,
  removeExtensionMark,
  removeExtensionMarkById,
  removeExtensionSpace,
  saveExtensionMark,
  saveExtensionPens,
  saveExtensionPicture,
  saveExtensionSpace,
  takeExtensionMarks,
  takeExtensionSpace,
  dropExtensionSpace,
  watchExtension,
  type Met,
} from './bridge';
import * as local from './storage';
import type { Restored } from '../../src/core/backup';
import type { TookIn } from '../../src/core/bridge';
import { graveOf, type Space } from '../../src/core/spaces';
import type { SyncStore } from '../../src/core/sync';
import type { Mark, PenId } from '../../src/core/types';

/**
 * Where the library reads from.
 *
 * On Free there is no sync, so the highlights are on the device the extension
 * is installed on and nowhere else. When the extension is here, the bridge is
 * the library's source and the app's own storage is left alone; when it is
 * not: a phone, a machine Kona was never installed on, the library opened
 * signed out, the app reads what it has itself.
 *
 * It is deliberately one or the other and never both at once. Merging two
 * stores on every read is how the same highlight comes to exist twice with
 * different notes, which is the duplicated *meaning* the design log counts as
 * a defect rather than a cost.
 */
export interface LibrarySource {
  /** Where this library is actually reading from, which the account row says. */
  readonly kind: 'extension' | 'device';
  marks(): Promise<Mark[]>;
  spaces(): Promise<Space[]>;
  /**
   * The pens in the case on this device (12, rule 7).
   *
   * It follows the same one-or-the-other rule as the highlights, for a sharper
   * reason: where the extension is installed, the bar in the page marks with
   * *its* palette, so a library editing its own list would offer pens you
   * could not then mark with.
   */
  pens(): Promise<PenId[]>;
  savePens(pens: readonly PenId[]): Promise<void>;
  /**
   * Writing a space back where it was read from.
   *
   * This used to go straight to the device on the grounds that the extension
   * and the web app share one store, which is not true: they are two origins
   * with two stores and the bridge is the only thing between them. A space
   * made in the library while the extension was installed was written where
   * the panel could never see it, so setting it active while you read, which
   * is the whole of 1a, could not work.
   */
  saveSpace(space: Space): Promise<void>;
  removeSpace(id: string): Promise<void>;
  /**
   * A kept picture's bytes (18). Null where there are none: a picture a site
   * would not let Kona copy, or a device that has never had the extension and
   * so has never captured one.
   */
  image(markId: string): Promise<string | null>;
  save(mark: Mark): Promise<void>;
  remove(mark: Mark): Promise<void>;
  watch(onChange: () => void): () => void;

  // The rest is not always there. The page is newer than the extension for as
  // long as a store review takes, and what an older one cannot do is left off
  // rather than done to the other store: a restore that reported a success and
  // put everything where nobody looks is what that costs. Whoever finds one of
  // these missing says the extension needs updating.

  /** Read a backup in, pictures and pens with it. */
  restore?(backup: Restored): Promise<Arrived>;
  /** This library, as a folder sync is allowed to see it. */
  sync?: SyncStore;
  /**
   * Go to the page and land on the words. Only the extension can: it knows
   * which chat or frame a passage was in, and an ordinary link does not. It
   * fails where that does not work out, and the link is still there.
   */
  open?(mark: Mark): Promise<void>;
}

/** What a restore did, for the screen to say. */
export interface Arrived {
  marks: TookIn;
  spaces: TookIn;
  /** Pens that were not in the case already. */
  pens: number;
  pictures: number;
  /** Pictures that were in the file and could not be kept, for want of room. */
  lost: number;
}

/**
 * The pictures after the highlights they belong to, one at a time.
 *
 * One that will not fit must not undo the rest. The words are in by then, and
 * the screen says how many pictures are not.
 */
async function picturesIn(
  pictures: Restored['pictures'],
  keep: (id: string, data: string) => Promise<void>,
): Promise<Pick<Arrived, 'pictures' | 'lost'>> {
  const count = { pictures: 0, lost: 0 };
  for (const [id, data] of Object.entries(pictures)) {
    try {
      await keep(id, data);
      count.pictures += 1;
    } catch {
      count.lost += 1;
    }
  }
  return count;
}

const fromExtension = ({ can }: Met): LibrarySource => ({
  kind: 'extension',
  marks: loadExtensionMarks,
  spaces: loadExtensionSpaces,
  save: saveExtensionMark,
  pens: loadExtensionPens,
  savePens: saveExtensionPens,
  saveSpace: saveExtensionSpace,
  image: loadExtensionImage,
  removeSpace: removeExtensionSpace,
  // The extension keys highlights by the page they are on, so removing one
  // needs the page as well as the id.
  remove: (mark) => removeExtensionMark(mark.site, mark.pageId, mark.id),
  watch: watchExtension,
  ...(can.has('restore')
    ? {
        restore: async (backup: Restored) => {
          const { marks, spaces, pens } = await importIntoExtension(backup);
          return { marks, spaces, pens, ...(await picturesIn(backup.pictures, saveExtensionPicture)) };
        },
      }
    : {}),
  // An extension that cannot drop a space keeps it: the pass still runs.
  ...(can.has('sync')
    ? {
        sync: can.has('dropSpace')
          ? { ...extensionSync, removeSpace: dropExtensionSpace }
          : extensionSync,
      }
    : {}),
  ...(can.has('open') ? { open: openInExtension } : {}),
});

const extensionSync: SyncStore = {
  marks: loadExtensionMarks,
  spaces: loadExtensionSpaces,
  deleted: loadExtensionGone,
  saveMark: (mark) => takeExtensionMarks([mark]),
  saveMarks: takeExtensionMarks,
  saveSpace: takeExtensionSpace,
  removeMark: removeExtensionMarkById,
};

const fromDevice: LibrarySource = {
  kind: 'device',
  marks: local.loadAll,
  spaces: local.loadSpaces,
  save: local.save,
  pens: async () => local.loadPens(),
  savePens: async (pens) => local.savePens(pens),
  saveSpace: local.saveSpace,
  image: local.loadPicture,
  removeSpace: local.removeSpace,
  remove: (mark) => local.remove(mark.id),
  watch: local.watch,
  restore: async (backup) => {
    const marks = await local.importMarks(backup.marks);
    const spaces = await local.importSpaces(backup.spaces);
    const have = local.loadPens();
    const more = backup.pens.filter((pen) => !have.includes(pen));
    if (more.length > 0) local.savePens([...have, ...more]);
    return { marks, spaces, pens: more.length, ...(await picturesIn(backup.pictures, local.savePicture)) };
  },
  sync: local.syncStore,
};

/**
 * Asked once, when the library opens.
 *
 * Not re-asked on every read: the answer cannot change without the page being
 * reloaded, since installing an extension does not inject its content script
 * into tabs that were already open.
 */
export async function openLibrary(): Promise<LibrarySource> {
  const met = await meetExtension();
  return met ? fromExtension(met) : fromDevice;
}

/** What this page is holding in its own store, and the library is not. */
export type LeftBehind = Pick<Restored, 'marks' | 'spaces'>;

/**
 * Whether this page has anything in its own store while the extension is the
 * one being read.
 *
 * There are two ways to have some. The library was used here before the
 * extension was installed, or a backup was restored by a Kona that put it in
 * the wrong place and said it had worked. Either way they are somebody's and
 * nothing has ever mentioned them, so Settings does, and brings them over
 * when asked. Never by itself: two stores merged without being asked is how
 * one highlight comes to exist twice.
 */
export async function leftBehind(source: LibrarySource): Promise<LeftBehind> {
  const none: LeftBehind = { marks: [], spaces: [] };
  if (source.kind !== 'extension') return none;
  try {
    const [marks, spaces] = [await local.loadAll(), await local.loadSpaces()];
    if (marks.length === 0 && spaces.length === 0) return none;
    const there = new Set((await source.marks()).map((mark) => mark.id));
    const spacesThere = new Set((await source.spaces()).map(graveOf));
    // Brought over once and deleted since is not left behind.
    const gone = new Set(((await source.sync?.deleted()) ?? []).map((one) => one.id));
    const behind = marks.filter((mark) => !there.has(mark.id) && !gone.has(mark.id));
    const ids = new Set(behind.map((mark) => mark.id));
    return {
      marks: behind,
      // A space that is there already still comes for the highlights of it
      // that are not. Reading one in joins the two and replaces neither.
      spaces: spaces.filter((space) =>
        spacesThere.has(graveOf(space))
          ? space.markIds.some((id) => ids.has(id))
          : !gone.has(graveOf(space)),
      ),
    };
  } catch {
    // Nothing can be said about a store that will not open.
    return none;
  }
}

/** Brings those over, and leaves them where they were as well. */
export async function bringIn(source: LibrarySource): Promise<Arrived | null> {
  if (!source.restore) return null;
  const { marks, spaces } = await leftBehind(source);
  const pictures: Record<string, string> = {};
  for (const mark of marks) {
    const data = mark.image?.kept ? await local.loadPicture(mark.id) : null;
    if (data) pictures[mark.id] = data;
  }
  return source.restore({ marks, spaces, deleted: [], pens: local.ownPens(), pictures });
}
