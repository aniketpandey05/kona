import type { MessageRef } from '../adapters/types';
import { fingerprint } from './fingerprint';
import {
  betterOf,
  canApproximate,
  isDoubtful,
  matchApproximately,
  matchExactly,
  searchable,
  type QuoteMatch,
  type SearchText,
  type TextQuote,
} from './quote';
import { buildTextIndex, rangeFromSpan, type TextIndex } from './textIndex';
import type { Mark, MessageAnchor } from './types';

export interface ResolvedMark {
  mark: Mark;
  message: MessageRef;
  range: Range;
}

export interface ResolveMarksOptions {
  /**
   * Whether this highlight may be looked for approximately, this time.
   *
   * Asked once for each highlight that is not on the page word for word, or
   * is there only with less than half of its surroundings, and right before
   * the work is done, so an answer of *not now* can come from a clock. Every
   * highlight has had its cheap passes by then. Left out, the answer is always
   * yes. Told no, one found word for word is placed there as it always was.
   */
  approximate?: (mark: Mark) => boolean;
  /**
   * What a passage says now, by highlight, where it no longer says what was
   * kept. Filled in here and read back here: the next look at the same page
   * finds it for the price of an `indexOf`. Keep it for as long as the page.
   */
  remembered?: Map<string, string>;
}

export interface Resolution {
  resolved: ResolvedMark[];
  /** Looked for in every way there is, and not on the page. */
  missing: Mark[];
  /**
   * Not on the page word for word, and not looked for any further because
   * `approximate` said no. Not found *yet*, which is not the same as missing.
   * One that was on it word for word is in `resolved` instead, never here.
   */
  skipped: Mark[];
  /** Milliseconds spent on this call, and on each highlight looked for approximately. */
  cost: { total: number; approximate: Map<string, number> };
}

type ContentRootOf = (message: MessageRef) => Element;

/** A message, with everything that has to be worked out about it worked out once. */
interface Page {
  message: MessageRef;
  index: TextIndex;
  source: SearchText;
  /** Whether this is the text the message had when it was marked. */
  reads(print: string): boolean;
}

interface Found {
  page: Page;
  match: QuoteMatch;
}

/**
 * How much of the kept surroundings count as most of them.
 *
 * More than half, so that one side on its own is never enough: two drafts of
 * the same reply often agree up to the passage and part ways after it.
 */
const MOST = 0.6;
const A_FEW = 8;
/** What the same author is worth, in characters of matching surroundings. */
const SAME_ROLE = 8;
/** A message that has not changed a letter, which outweighs everything else. */
const SAME_TEXT = 1_000_000;
/** Long enough that a whole message saying exactly this is the one: not *yes*. */
const A_QUESTION = 20;

export function describeMessage(message: MessageRef, text: string): MessageAnchor {
  return {
    messageId: message.messageId,
    role: message.role,
    index: message.index,
    fingerprint: fingerprint(text),
  };
}

/**
 * The tidied text of a message that has not changed since the last look.
 *
 * Kona looks again every time a page moves, and in a chat everything but the
 * reply being written is the same as it was a second ago.
 */
const lately = new WeakMap<Element, { source: SearchText; print?: string }>();

function knownOf(root: Element, text: string) {
  const before = lately.get(root);
  if (before?.source.text === text) return before;
  const known = { source: searchable(text) };
  lately.set(root, known);
  return known;
}

export function resolveMarks(
  marks: Mark[],
  messages: MessageRef[],
  contentRootOf: ContentRootOf,
  { approximate = () => true, remembered }: ResolveMarksOptions = {},
): Resolution {
  const began = performance.now();
  const pages = new Map<Element, Page>();
  const read = (message: MessageRef): Page => {
    const root = contentRootOf(message);
    let page = pages.get(root);
    if (!page) {
      const index = buildTextIndex(root);
      const known: { source: SearchText; print?: string } = knownOf(root, index.text);
      page = {
        message,
        index,
        source: known.source,
        reads: (print) => (known.print ??= fingerprint(index.text)) === print,
      };
      pages.set(root, page);
    }
    return page;
  };

  const found = new Map<Mark, ResolvedMark>();
  const skipped = new Set<Mark>();
  const spent = new Map<string, number>();
  const place = (mark: Mark, hit: Found | null): boolean => {
    const range = hit && rangeFromSpan(hit.page.index, hit.match.span);
    if (range) found.set(mark, { mark, message: hit.page.message, range });
    return !!range;
  };

  // Every highlight is asked for word for word, in every message, before any
  // is asked for approximately. Both orders find the same highlights, but this
  // one does not pay for approximate matching on a page where the passage is
  // sitting there unchanged, which is nearly every page.
  const elusive: { mark: Mark; quote: TextQuote; anchor: MessageAnchor; exactly: Found | null }[] = [];
  for (const mark of marks) {
    const anchor = mark.message;
    // Nothing to place on this page if it was never anchored to a message.
    if (!anchor) continue;
    const { quote } = mark;
    if (!quote) {
      const page = wholeMessage(anchor, messages, read);
      if (page) {
        found.set(mark, { mark, message: page.message, range: wholeMessageRange(page.index.root) });
      }
      continue;
    }
    // Word for word with less than half of its surroundings, it may be
    // another copy of the words, while its own copy had one of them changed.
    // That is looked for before landing, the way anything approximate is.
    const exactly = wordForWord(mark, quote, anchor, messages, read);
    if (exactly && !isDoubtful(exactly.match) && place(mark, exactly)) continue;
    const now = remembered?.get(mark.id);
    const asItIsNow = now ? { ...quote, exact: now } : null;
    const before = asItIsNow && nearEnough(mark, asItIsNow, anchor, messages, read, matchExactly);
    if (before && betterOf(exactly, before, matchOf) === before && place(mark, before)) continue;
    elusive.push({ mark, quote, anchor, exactly });
  }

  for (const { mark, quote, anchor, exactly } of elusive) {
    const asFound = () => !!exactly && place(mark, exactly);
    if (!canApproximate(quote) || whereItMayHaveChanged(anchor, messages).length === 0) {
      asFound();
      continue;
    }
    if (!approximate(mark)) {
      if (!asFound()) skipped.add(mark);
      continue;
    }
    const from = performance.now();
    const hit = nearEnough(mark, quote, anchor, messages, read, matchApproximately);
    const chosen = betterOf(exactly, hit, matchOf);
    if (place(mark, chosen) && chosen === hit && hit) {
      const { start, end } = hit.match.span;
      remembered?.set(mark.id, hit.page.index.text.slice(start, end));
    }
    spent.set(mark.id, performance.now() - from);
  }

  return {
    resolved: marks.flatMap((mark) => found.get(mark) ?? []),
    missing: marks.filter((mark) => !found.has(mark) && !skipped.has(mark)),
    skipped: [...skipped],
    cost: { total: performance.now() - began, approximate: spent },
  };
}

type Read = (message: MessageRef) => Page;

const matchOf = (found: Found): QuoteMatch => found.match;

const own = (anchor: MessageAnchor, messages: MessageRef[]): MessageRef | undefined =>
  anchor.messageId ? messages.find((m) => m.messageId === anchor.messageId) : undefined;

/**
 * The passage exactly as it was kept, in the message it most likely came from.
 *
 * The message the highlight was made in, when the page says which that is, is
 * the answer wherever in it the words are. Otherwise every message is a
 * candidate and the best one wins, not the nearest. Commands and short
 * instructions are what people keep from a chat, and they are said again and
 * again: taking the first reply that held the words put two highlights in
 * three on the wrong one whenever the top of a chat had not loaded.
 */
function wordForWord(
  mark: Mark,
  quote: TextQuote,
  anchor: MessageAnchor,
  messages: MessageRef[],
  read: Read,
): Found | null {
  const mine = own(anchor, messages);
  if (mine) {
    const page = read(mine);
    const match = matchExactly(page.source, quote);
    if (match) return { page, match };
  }
  return best(
    messages.filter((message) => message !== mine),
    anchor,
    read,
    ({ source }) => matchExactly(source, quote),
    (page, match) => {
      // An ordinary page is one message, and there is no other to confuse it with.
      if (mark.site === 'web') return match.trusted;
      // Nothing in a chat is edited in place, so in the right message the
      // surroundings are there as well as the words. Where they are not, the
      // message is another one that happens to say the same thing.
      return (
        page.reads(anchor.fingerprint) ||
        mostlyThere(page, match) ||
        (!anchor.messageId && fillsIt(page, match))
      );
    },
  );
}

/**
 * The passage as the page has it now, where it no longer says what was kept.
 *
 * Only in the message it was made in, if the page says which that is or ought
 * to. A chat with half its messages scrolled away is full of sentences that
 * nearly match the one that is missing, and calling one of those the
 * highlight is worse than saying it is further up.
 */
function nearEnough(
  mark: Mark,
  quote: TextQuote,
  anchor: MessageAnchor,
  messages: MessageRef[],
  read: Read,
  look: (source: SearchText, quote: TextQuote) => QuoteMatch | null,
): Found | null {
  return best(
    whereItMayHaveChanged(anchor, messages),
    anchor,
    read,
    ({ source }) => look(source, quote),
    (page, match) =>
      match.trusted && (mark.site === 'web' || !!anchor.messageId || mostlyThere(page, match)),
  );
}

function whereItMayHaveChanged(anchor: MessageAnchor, messages: MessageRef[]): MessageRef[] {
  if (!anchor.messageId) return messages;
  const mine = own(anchor, messages);
  return mine ? [mine] : [];
}

/**
 * The best of the messages that could hold a passage.
 *
 * Surroundings decide, and a message that reads exactly as it did then beats
 * any amount of them. The author is a preference and never a condition: a
 * highlight made while the site was read the wrong way carries the wrong one.
 * Position settles ties and nothing more, because a site that loads a chat
 * from the bottom numbers its messages differently every time.
 *
 * It is also the order they are read in, so a chat that is as it was is done
 * after one message: nothing further away can beat the same words, in the same
 * message, by the same author.
 */
function best(
  messages: MessageRef[],
  anchor: MessageAnchor,
  read: Read,
  look: (page: Page) => QuoteMatch | null,
  accept: (page: Page, match: QuoteMatch) => boolean,
): Found | null {
  const away = (message: MessageRef) => {
    const steps = Math.abs(message.index - anchor.index);
    return steps / (steps + 1) - (message.role === anchor.role ? SAME_ROLE : 0);
  };
  let winner: Found | null = null;
  let bestScore = -Infinity;
  for (const message of [...messages].sort((a, b) => away(a) - away(b))) {
    const page = read(message);
    const match = look(page);
    if (!match || !accept(page, match)) continue;
    const same = messages.length > 1 && page.reads(anchor.fingerprint);
    const score = match.context - match.errors - away(message) + (same ? SAME_TEXT : 0);
    if (score <= bestScore) continue;
    bestScore = score;
    winner = { page, match };
    if (same && match.context === match.kept) break;
  }
  return winner;
}

/**
 * Enough of the surroundings to pick one message out of many.
 *
 * Where the passage was nearly all of its message there were hardly any to
 * keep, so it has to be nearly all of this one too: *yes* on its own is not
 * the *yes* in the middle of somebody else's sentence. When no message can be
 * recognised and the whole page is read as one, there are no edges to hold it
 * to, and being the only place that says it has to do.
 */
function mostlyThere({ message }: Page, match: QuoteMatch): boolean {
  const { context, kept, comparable } = match;
  const isPage = message.index < 0;
  const enough = kept >= A_FEW ? context >= A_FEW : isPage ? match.alone : match.edges;
  return enough && context >= comparable * MOST;
}

/**
 * All of a message, give or take a word, whose surroundings were read from
 * outside it: a highlight from a chat that was once filed as an ordinary page.
 */
function fillsIt({ index }: Page, { span, context, comparable }: QuoteMatch): boolean {
  const said = span.end - span.start;
  return (
    said >= A_QUESTION && context === comparable && index.text.trim().length - said < A_FEW
  );
}

/** A message marked as a whole: by its id, or by being the same text. */
function wholeMessage(anchor: MessageAnchor, messages: MessageRef[], read: Read): Page | null {
  const mine = own(anchor, messages);
  if (mine) return read(mine);
  const same = messages.map(read).filter((page) => page.reads(anchor.fingerprint));
  const cost = ({ message }: Page) =>
    (message.role === anchor.role ? 0 : messages.length) + Math.abs(message.index - anchor.index);
  return same.sort((a, b) => cost(a) - cost(b))[0] ?? null;
}

function wholeMessageRange(root: Element): Range {
  const range = root.ownerDocument.createRange();
  range.selectNodeContents(root);
  return range;
}
