/**
 * Everything you have, in one file you can move.
 *
 * It is the way across that needs nothing arranged first, no folder, no sync
 * client, no second machine already running, which makes what it leaves out
 * as important as what it holds. It used to hold only highlights, so a backup
 * restored on a new machine arrived with every passage you had ever kept and
 * none of the questions you had been asking, none of what you concluded, and
 * none of the discussion. That is silent loss of the part that took the most
 * work, and the reason this file carries spaces too, and since then the
 * pictures you kept and the pens in your case.
 *
 * It used to carry who you were as well, a name and the private half of a
 * signing key, so that a restore did not land you as a stranger whose own
 * past conclusions no longer checked out against the name on them. There was
 * never anywhere to sign in, the row that held the name looked exactly like
 * somewhere you would, and it went. So this file is now only what you kept,
 * which is also one less reason to be careful about where you leave it.
 *
 * An older file may still carry an identity. Reading one drops it rather than
 * refusing the file, which is why the version did not have to change.
 */

import { prune, type Gone } from './gone';
import { isPen, isPicture, readMarks } from './markShape';
import type { Space } from './spaces';
import { cleanSpace } from './spaceShare';
import type { Mark, PenId } from './types';

export interface Backup {
  app: 'kona';
  version: 2;
  exportedAt: number;
  marks: Mark[];
  spaces?: Space[];
  /**
   * **Not written any more, and ignored on the way in.** Kona used to keep a
   * name and a signing key for you, so that a space you handed over could say
   * who gathered what. There was nothing to sign in to and the row that held
   * it looked exactly like somewhere you would, so the whole of it went. An
   * older file may still carry this; reading one simply drops it, which is
   * why the version did not have to change.
   */
  identity?: never;
  /**
   * Highlights that were deleted, and when, so a deletion survives the merge
   * rather than being handed back by the other side.
   *
   * **Still version 2, deliberately.** This is an optional field, so a copy of
   * Kona that has never heard of it reads the file exactly as before and
   * ignores it. Bumping the version would make the older copy refuse a file it
   * can in fact read, and the two halves of this product update at different
   * speeds: the web app deploys the moment something lands, the extension
   * waits on a store review. A folder they share has to stay readable by both
   * for as long as that gap lasts.
   */
  deleted?: Gone[];
  /**
   * The pens in your case, and the pictures you kept, by the highlight each
   * belongs to. Optional for the same reason `deleted` is, and still version 2.
   *
   * A picture is only ever in a backup you make yourself. A synced folder is
   * rewritten whole on every change, and one kept chart weighs more than a
   * hundred passages, so `sync.ts` never writes these and never reads them.
   */
  pens?: PenId[];
  pictures?: Record<string, string>;
}

export interface Restored {
  marks: Mark[];
  spaces: Space[];
  deleted: Gone[];
  pens: PenId[];
  /** The bytes of each kept picture, by the id of its highlight. */
  pictures: Record<string, string>;
  /** Entries among the highlights that were not one, where there were any. */
  unread?: number;
}

export function createBackup(
  marks: readonly Mark[],
  spaces: readonly Space[] = [],
  deleted: readonly Gone[] = [],
  kept: { pens?: readonly PenId[]; pictures?: Readonly<Record<string, string>> } = {},
): string {
  const backup: Backup = {
    app: 'kona',
    version: 2,
    exportedAt: Date.now(),
    marks: [...marks],
    ...(spaces.length > 0 ? { spaces: [...spaces] } : {}),
    ...(deleted.length > 0 ? { deleted: [...deleted] } : {}),
    ...(kept.pens?.length ? { pens: [...kept.pens] } : {}),
    ...(kept.pictures && Object.keys(kept.pictures).length > 0
      ? { pictures: { ...kept.pictures } }
      : {}),
  };
  return JSON.stringify(backup, null, 2);
}

/**
 * Reads a backup file, keeping only what looks like the real thing.
 *
 * A backup is usually your own, but it arrives as a file like any other, so
 * it is treated like one: spaces go through the same validation a space
 * somebody sent you does, highlights are read field by field (`markShape.ts`),
 * and a claim that is not supported by the rest of the file is dropped rather
 * than trusted.
 *
 * Older backups, and the bare array of highlights the very first ones were,
 * still read. They simply have no spaces in them.
 */
export function readBackup(text: string, allowEmpty = false): Restored {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't readable as a backup.");
  }
  const raw = (Array.isArray(data) ? null : (data as Partial<Backup> | null)) ?? null;
  const rawMarks = Array.isArray(data) ? data : raw?.marks;
  if (!Array.isArray(rawMarks)) throw new Error("That file doesn't look like a backup.");

  const exportedAt = typeof raw?.exportedAt === 'number' ? raw.exportedAt : 0;
  const marks = readMarks(rawMarks, exportedAt);
  const held = new Set(marks.map((mark) => mark.id));
  const spaces = Array.isArray(raw?.spaces)
    ? raw.spaces.map((entry) => cleanSpace(entry, held)).filter((space): space is Space => !!space)
    : [];

  // A backup with nothing in it is somebody having picked the wrong file, and
  // saying so is more use than an empty restore. A sync file with nothing in
  // it is the ordinary first state of a shared folder, so that caller asks for
  // it to be allowed.
  if (!allowEmpty && marks.length === 0 && spaces.length === 0) {
    throw new Error('No highlights were found in that file.');
  }
  // Pruned on the way in as well as on the way out: a file left in a folder
  // for a year should not be able to re-delete something on the strength of a
  // tombstone everybody else has long since forgotten.
  const deleted = prune(Array.isArray(raw?.deleted) ? (raw.deleted as Gone[]) : []);
  const pens = (Array.isArray(raw?.pens) ? raw.pens : []).filter(isPen);

  // Only for a highlight that came in the same file, and only what is a
  // picture: these are drawn on screen, and an address in here would be a
  // request to somewhere the moment the library was opened.
  const pictures: Record<string, string> = {};
  for (const [id, data] of Object.entries(raw?.pictures ?? {})) {
    if (held.has(id) && isPicture(data)) pictures[id] = data;
  }
  const unread = rawMarks.length - marks.length;
  return {
    marks,
    spaces,
    deleted,
    pens: [...new Set(pens)].slice(0, 100),
    pictures,
    ...(unread > 0 ? { unread } : {}),
  };
}
