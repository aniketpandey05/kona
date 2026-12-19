/**
 * One highlight, read field by field from whatever claims to be one.
 *
 * A space in a file has always been rebuilt this way. A highlight was checked
 * for four fields and trusted for the rest, so one entry with a number where
 * its tags should be was taken in, reported as a success, and then threw every
 * time the library was drawn. One bad entry closed the whole library for good.
 *
 * So there is one reader, and every door uses it: a backup or a synced file,
 * a highlight handed across the bridge, and the page reading its own store,
 * which is what opens a library that was already broken this way.
 *
 * **What is wrong is let go and the words are kept.** An optional field of the
 * wrong shape is dropped, and only a highlight missing what it cannot do
 * without is dropped whole. And what is *unknown* is kept, as long as it is
 * plain: the web library updates the day a change lands and the extension
 * waits on a store review, so one of them is always meeting fields the other
 * added, and throwing those away would lose them on the next save.
 */

import type { ImageAnchor } from './image';
import { DEFAULT_PENS } from './pens';
import type { TextQuote } from './quote';
import { paged, type AsStored, type Mark, type MessageAnchor, type PenId } from './types';

type Raw = Record<string, unknown>;

/**
 * The highlight in there, or null when there is not one.
 *
 * `when` is the time to use for one that carries none. Handed in rather than
 * read off the clock, because a folder is compared by these times: a highlight
 * that came out with a new one on every read would be written back for ever.
 */
export function readMark(value: unknown, when = 0): Mark | null {
  const raw = record(value);
  if (!raw) return null;

  const { id, snapshot } = raw;
  if (!words(id) || typeof snapshot !== 'string') return null;
  if (typeof raw.site !== 'string') return null;
  // Either name. A highlight kept from before the rename carries only the old
  // one, and insisting on the new one would quietly drop all of them.
  if (typeof raw.pageId !== 'string' && typeof raw.conversationId !== 'string') return null;

  const createdAt = time(raw.createdAt) ?? time(raw.updatedAt) ?? when;
  const quote = readQuote(raw.quote);
  const message = readMessage(raw.message);
  const image = readImage(raw.image);
  const tags = Array.isArray(raw.tags) ? raw.tags.filter(words) : [];
  const order = number(raw.order);
  const archivedAt = time(raw.archivedAt);

  const mark: AsStored = {
    ...extras(raw, KNOWN),
    id,
    site: siteOf(raw.site),
    ...(typeof raw.pageId === 'string' ? { pageId: raw.pageId } : {}),
    ...(typeof raw.pageTitle === 'string' ? { pageTitle: raw.pageTitle } : {}),
    ...(typeof raw.conversationId === 'string' ? { conversationId: raw.conversationId } : {}),
    ...(typeof raw.conversationTitle === 'string'
      ? { conversationTitle: raw.conversationTitle }
      : {}),
    // Kept whatever it says. `linkToMark` decides what may be followed, and an
    // address that may not be gets no link rather than no highlight.
    url: typeof raw.url === 'string' ? raw.url : '',
    ...(message ? { message } : {}),
    ...(quote ? { quote } : {}),
    label: typeof raw.label === 'string' ? raw.label : '',
    color: isPen(raw.color) ? raw.color : 'yellow',
    ...(raw.landing === 'lost' ? { landing: 'lost' } : {}),
    ...(image ? { image } : {}),
    ...(typeof raw.note === 'string' ? { note: raw.note } : {}),
    ...(order !== undefined ? { order } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    snapshot,
    ...(archivedAt !== undefined ? { archivedAt } : {}),
    createdAt,
    updatedAt: time(raw.updatedAt) ?? createdAt,
  };
  return paged(mark);
}

/** Every highlight in a list, leaving out what is not one. */
export function readMarks(values: unknown, when = 0): Mark[] {
  if (!Array.isArray(values)) return [];
  return values
    .map((value) => readMark(value, when))
    .filter((mark): mark is Mark => mark !== null);
}

const KNOWN = new Set([
  'id',
  'site',
  'pageId',
  'pageTitle',
  'conversationId',
  'conversationTitle',
  'url',
  'message',
  'quote',
  'label',
  'color',
  'landing',
  'image',
  'note',
  'order',
  'tags',
  'snapshot',
  'archivedAt',
  'createdAt',
  'updatedAt',
]);

/** Without its words a quote finds nothing, so it goes and the snapshot stays. */
function readQuote(value: unknown): TextQuote | null {
  const raw = record(value);
  if (!raw || !words(raw.exact)) return null;
  return {
    ...extras(raw, QUOTE),
    exact: raw.exact,
    prefix: typeof raw.prefix === 'string' ? raw.prefix : '',
    suffix: typeof raw.suffix === 'string' ? raw.suffix : '',
    start: number(raw.start) ?? 0,
  };
}
const QUOTE = new Set(['exact', 'prefix', 'suffix', 'start']);

function readMessage(value: unknown): MessageAnchor | null {
  const raw = record(value);
  if (!raw || (raw.role !== 'user' && raw.role !== 'assistant')) return null;
  return {
    ...extras(raw, MESSAGE),
    ...(words(raw.messageId) ? { messageId: raw.messageId } : {}),
    role: raw.role,
    index: number(raw.index) ?? 0,
    fingerprint: typeof raw.fingerprint === 'string' ? raw.fingerprint : '',
  };
}
const MESSAGE = new Set(['messageId', 'role', 'index', 'fingerprint']);

/**
 * Both halves of the way back to a picture, or neither. Guessing the place of
 * one among the page's pictures would land on a different picture.
 */
function readImage(value: unknown): ImageAnchor | null {
  const raw = record(value);
  const index = number(raw?.index);
  if (!raw || typeof raw.src !== 'string' || index === undefined) return null;
  return {
    ...extras(raw, IMAGE),
    src: raw.src,
    index,
    width: number(raw.width) ?? 0,
    height: number(raw.height) ?? 0,
    kept: raw.kept === true,
  };
}
const IMAGE = new Set(['src', 'index', 'width', 'height', 'kept']);

/**
 * A site this copy has never heard of keeps its name, since a later Kona may
 * know it. A name that every object in the language answers to does not: the
 * site labels are looked up by it.
 */
function siteOf(site: string): Mark['site'] {
  return (/^[a-z][a-z0-9-]{0,39}$/.test(site) && !(site in Object.prototype)
    ? site
    : 'web') as Mark['site'];
}

/** One of the four names, or a colour of your own (`pens.ts`). */
export function isPen(value: unknown): value is PenId {
  return (
    typeof value === 'string' &&
    (DEFAULT_PENS.includes(value) || /^#[0-9a-f]{6}@\d{1,3}$/i.test(value))
  );
}

/**
 * Far above what `scaleTo` can produce at 1400 pixels, so nothing Kona kept is
 * ever refused, and low enough that one entry cannot fill the disk.
 */
const LARGEST_PICTURE = 8_000_000;

/**
 * A kept picture, as its own bytes and nothing else.
 *
 * Strict, because what passes ends up in an `img`. An address would be fetched
 * from whoever wrote the file, which decision 6 forbids, and an SVG is a
 * document rather than a picture.
 */
export function isPicture(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > LARGEST_PICTURE) return false;
  const head = /^data:image\/(?:webp|png|jpeg);base64,/.exec(value);
  if (!head || value.length === head[0].length) return false;
  // Looked for what must not be there, rather than matched whole: a pattern
  // that has to remember eight million characters is one that can run out.
  return !/[^A-Za-z0-9+/]/.test(value.slice(head[0].length).replace(/={1,2}$/, ''));
}

/**
 * What a later Kona wrote that this one has no name for, where it is plain.
 *
 * Bounded, because a file can be one somebody else writes to: a handful of
 * fields, short words, numbers, yes or no, and small boxes of the same.
 */
function extras(raw: Raw, known: ReadonlySet<string>): Raw {
  const out: Raw = {};
  let room = 24;
  for (const [name, value] of Object.entries(raw)) {
    if (known.has(name) || name in Object.prototype) continue;
    if (room === 0) break;
    const kept = plain(value, 3);
    if (kept === undefined) continue;
    out[name] = kept;
    room -= 1;
  }
  return out;
}

/** The same for anything else that is rebuilt field by field. */
export function plainExtras(value: unknown, known: ReadonlySet<string>): Raw {
  const raw = record(value);
  return raw ? extras(raw, known) : {};
}

const LONGEST_EXTRA = 10_000;

function plain(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return value.length <= LONGEST_EXTRA ? value : undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'boolean') return value;
  if (depth === 0) return undefined;
  if (Array.isArray(value)) {
    if (value.length > 100) return undefined;
    return value.map((each) => plain(each, depth - 1)).filter((each) => each !== undefined);
  }
  const box = record(value);
  return box ? extras(box, NOTHING) : undefined;
}
const NOTHING: ReadonlySet<string> = new Set();

function record(value: unknown): Raw | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Raw)
    : null;
}

function words(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** A time a date can be made of. One further out than that throws when drawn. */
function time(value: unknown): number | undefined {
  const at = number(value);
  return at !== undefined && Math.abs(at) <= 8.64e15 ? at : undefined;
}
