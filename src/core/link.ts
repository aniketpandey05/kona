import { hasWord, UNSPACED, wordsIn, type Landing } from './fragment';
import { UNDESCRIBED } from './image';
import { cleanPassage, INVISIBLE, NO_BREAK_SPACE } from './text';
import type { Mark } from './types';

/**
 * Builds a link that lands on the highlighted passage in any modern browser,
 * using the URL text fragment syntax:
 *
 *   https://example.com/page#:~:text=prefix-,exact,-suffix
 *
 * The browser finds the text, scrolls to it and highlights it on its own, so
 * these links work for people who have never installed Kona, and on a phone,
 * where no extension can run. Chrome 80+, Safari 16.1+ and Firefox 131+.
 */
export function linkToMark(mark: Mark): string {
  let url: URL;
  try {
    url = new URL(mark.url);
  } catch {
    return '';
  }
  // A highlight can arrive from a backup file or a shared space, which is
  // somebody else's data. `new URL` is happy with `javascript:alert(1)`, and
  // this string ends up as an href here and inside the exported Markdown,
  // which gets pasted into wikis and pull requests. Only the two schemes a
  // text fragment means anything in are allowed through; anything else gets
  // no link at all.
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';

  // Whatever the address already said after the hash is kept, because on some
  // sites it is the page: `#/route/9` without its route is the front door.
  // Where it was only an anchor it still helps, since a browser that cannot
  // find the words goes to the anchor instead. An older text directive, and
  // Kona's own `#bookmark=`, pointed at something else and go.
  const route = url.hash.slice(1).split(':~:')[0]!.replace(/^bookmark=.*$/, '');
  const fragment = textFragment(mark);
  url.hash = fragment ? `${route}:~:text=${fragment}` : route;
  return url.toString();
}

function textFragment(mark: Mark): string | null {
  // Looked at on the page, and there was nothing to tell it from another copy.
  if (mark.quote?.landing?.start === '') return null;
  const landing = checked(mark.quote?.landing) ?? guessed(mark);
  if (!landing) return null;
  const { start, end, before, after } = landing;
  return [
    before ? `${encode(before)}-,` : '',
    encode(start),
    end ? `,${encode(end)}` : '',
    after ? `,-${encode(after)}` : '',
  ].join('');
}

/** What was worked out on the page, as long as it is the shape it should be. */
function checked(landing: Landing | undefined): Landing | null {
  const said = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);
  const start = said(landing?.start);
  if (!start) return null;
  return { start, end: said(landing?.end), before: said(landing?.before), after: said(landing?.after) };
}

const WHOLE = 12;
const ENDS = 6;
/** Fewer words than this are likely to be on the page in some other place too. */
const ENOUGH = 3;
/**
 * Words at each end of a long passage kept before landings were worked out.
 * More than a page would use, since a page can see whether its opening words
 * are said anywhere else and a string cannot: the longer the opening, the less
 * likely it opens another paragraph too. *When sent by a server in* opens two
 * in the HTTP standard, and the browser goes to the first.
 */
const KEPT_ENDS = 10;
/** Fewer letters than this to go by, and a browser may well find them elsewhere first. */
const DISTINCT = 16;
/** Words of context to carry, where an opening needs them. */
const CONTEXT_WORDS = 3;
/** How far an opening may grow to take in the rest of a word it stopped inside. */
const A_TOKEN = 24;

/**
 * Where the browser may stop matching, as far as a string can show it: a line
 * break, the double spaces and tabs of a block of code, or a full stop with a
 * capital straight after it, which is two paragraphs whose markup had nothing
 * between them.
 */
const BREAK = /\s*[\n\r]\s*|\t+| {2,}|(?<=\p{Ll}{2}[.!?:]["”’)]?)(?=\p{Lu}\p{Ll})/gu;

/**
 * The same thing for a highlight with no landing on it: one kept before Kona
 * worked them out, or one that came from a share sheet.
 *
 * All there is to go on is a string, so this is a guess, and a wrong guess
 * is worse than none: a link that finds nothing opens the page at the top,
 * and one that finds the same words somewhere else takes the reader to
 * something they never kept. So an opening that could easily be said
 * elsewhere carries the whole words beside it, and where it has none it is
 * not a link to words at all.
 *
 * The context either side was cut at a number of characters, and runs over
 * the edges of blocks without saying so, so only whole words that sit next to
 * the opening with nothing but space between are taken from it.
 *
 * A passage of a word or two is no use without it: the first *function* on a
 * page about functions is not the one that was kept, and the first
 * *Etymology* is in the list of contents. There the whole words beside it
 * go in, and the link finds the right place or, where they were cut badly,
 * none.
 */
function guessed(mark: Mark): Landing | null {
  if (mark.image) return nearPicture(mark.snapshot);
  const tidy = (text = '') => text.replace(INVISIBLE, '').replace(NO_BREAK_SPACE, ' ');
  const lead = tidy(mark.quote?.prefix);
  const exact = tidy(mark.quote?.exact || mark.snapshot);
  const rest = tidy(mark.quote?.suffix);
  if (!exact.trim()) return null;

  const words = wordsIn(lead + exact + rest).map((word) => ({
    from: word.from - lead.length,
    to: word.to - lead.length,
  }));
  const whole = words.filter((word) => word.from >= 0 && word.to <= exact.length);
  // *preferred.When* is one word to anything that counts them, and two
  // paragraphs to a reader: no half of a word to drop.
  const around = lead + exact + rest;
  const breaksAt = (at: number) => {
    const from = Math.max(0, lead.length + at - 8);
    const near = around.slice(from, lead.length + at + 8);
    return [...near.matchAll(BREAK)].some((gap) => gap.index + from === lead.length + at);
  };
  const cut = (at: number) =>
    words.some((word) => word.from < at && at < word.to) && !breaksAt(at);

  // A letter on both sides of the join means the edge word is half of one, or
  // is stuck to a word in another block. Either way a browser cannot find it.
  const enough = whole.length >= ENOUGH;
  const from = enough && cut(0) ? whole[0]!.from : 0;
  const to = enough && cut(exact.length) ? whole.at(-1)!.to : exact.length;

  const lines = piecesOf(exact, from, to);
  // Line by line, since *March.Nobody* is one word to anything that counts them.
  const inside = (line: Piece) =>
    wordsIn(exact.slice(line.from, line.to)).map((word) => ({
      from: word.from + line.from,
      to: word.to + line.from,
    }));
  const weak = (line: Piece) => inside(line).length < ENOUGH;
  const said = (a: number, b: number) => cleanPassage(exact.slice(a, b));
  if (wordsIn(exact).length < ENOUGH || lines.length === 0) {
    const a = lines[0]?.from ?? 0;
    const b = lines.at(-1)?.to ?? exact.length;
    // With a sign left out in between, the words beside it do not meet these.
    return {
      start: said(a, b) || exact.trim(),
      ...beside(exact.slice(0, a).trim() ? '' : lead, exact.slice(b).trim() ? '' : rest),
    };
  }

  // A word or two with a line to themselves are often not a line at all, only
  // where the page's source was wrapped, and either way they would send the
  // browser to the first *the* on the page. The next line down that has
  // something to go by is still inside the passage. Where no line has, they
  // are read as one sentence unless they look like separate things.
  const wraps = !/\n\s*\n|[.!?:;]["”’)]?\s*\n/.test(exact);
  const strong = lines.filter((line) => !weak(line));
  const joined = { from: lines[0]!.from, to: lines.at(-1)!.to };
  const alone = strong.length === 0 && lines.length > 1 && midLine(lead, rest) && wraps;
  const first = alone ? joined : (strong[0] ?? lines[0]!);
  const last = alone ? joined : (strong.at(-1) ?? lines.at(-1)!);

  // The opening, and the closing if there is one, as places in `exact`.
  const opening = inside(first);
  const closing = last === first ? opening : inside(last);
  let start: Piece;
  let end: Piece | null = null;
  if (last === first && opening.length <= Math.max(WHOLE, 2 * KEPT_ENDS)) {
    start = first;
  } else {
    // An opening that stops inside *If-Unmodified-Since* is also the opening
    // of *If-Modified-Since*, and so on with any word joined by a sign.
    const stop = opening[KEPT_ENDS - 1]?.to ?? first.to;
    start = { from: first.from, to: wordEnd(exact, stop, first.to) };
    const begin = closing.at(-KEPT_ENDS)?.from ?? last.from;
    end = { from: wordStart(exact, begin, last === first ? start.to : last.from), to: last.to };
  }

  const landing: Landing = { start: said(start.from, start.to) };
  if (end) landing.end = said(end.from, end.to);
  if (!landing.start) return null;
  if (!isCommon(landing.start)) return landing;

  // Context only where nothing was taken off between it and the words.
  const text = lead + exact + rest;
  // Where what was kept was cut, or one block met another with nothing
  // between: a word across one of these may be half a word, or two.
  const joins = [
    ...(lead.length >= CONTEXT_CHARS ? [0] : []),
    lead.length,
    lead.length + exact.length,
    ...(rest.length >= CONTEXT_CHARS ? [text.length] : []),
  ];
  const raw = (piece: Piece) => exact.slice(piece.from, piece.to).replace(/\s+/g, ' ').trim();
  const closed = end ?? start;
  const before = raw(start).startsWith(landing.start.slice(0, A_TOKEN))
    ? wordsBefore(text, lead.length + start.from, joins)
    : undefined;
  const after = raw(closed).endsWith((landing.end ?? landing.start).slice(-A_TOKEN))
    ? wordsAfter(text, lead.length + closed.to, joins)
    : undefined;
  // The browser settles on the first opening it finds before it looks for the
  // closing, so only what comes before can steer one with two ends.
  if (end ? !before : !before && !after) return null;
  return { ...landing, ...(before ? { before } : {}), ...(!end && after ? { after } : {}) };
}

/** Whether words could well be on a page somewhere besides where they were kept. */
function isCommon(words: string): boolean {
  const letters = words.replace(/[^\p{L}\p{N}]/gu, '').length;
  if (UNSPACED.test(words)) return wordsIn(words).length < ENOUGH + 1 || letters < DISTINCT / 2;
  return words.split(/\s+/).filter(hasWord).length < ENOUGH || letters < DISTINCT;
}

/** The end of the word that `at` is in, as far as the next space, on the same line. */
function wordEnd(text: string, at: number, limit: number): number {
  const rest = /^\S*/.exec(text.slice(at, Math.min(limit, at + A_TOKEN)))![0];
  return at + rest.length < limit && !/\s/.test(text[at + rest.length] ?? '') ? at : at + rest.length;
}

function wordStart(text: string, at: number, limit: number): number {
  const lead = /\S*$/.exec(text.slice(Math.max(limit, at - A_TOKEN), at))![0];
  const from = at - lead.length;
  return from > limit && !/\s/.test(text[from - 1] ?? '') ? at : from;
}

/**
 * Words, with the stops, quotation marks and brackets that are drawn with
 * them, at the edge that meets the passage. Not a bullet or the sign that
 * links to a paragraph, which may not be drawn as text at all.
 */
const CLOSING = /[\p{L}\p{N}](?:(?![¶§•·‣])\p{P})*$/u;
const OPENING = /^(?:(?![¶§•·‣])\p{P})*[\p{L}\p{N}]/u;

/**
 * The whole words right before a place, with nothing but space between them
 * and it, and no break among them. A word across a join is not one to go by,
 * and nor is anything beyond it: *jsfunction* is a label and a line of code.
 */
function wordsBefore(text: string, at: number, joins: number[]): string | undefined {
  const head = text.slice(0, at).trimEnd();
  let from = 0;
  for (const gap of head.matchAll(BREAK)) if (gap.index + gap[0].length < head.length) from = gap.index + gap[0].length;
  const line = head.slice(from);
  if (!CLOSING.test(line)) return undefined;
  const all = wordsIn(line);
  const across = all.findLastIndex((w) => straddles(text, from + w.from, from + w.to, joins));
  const sure = all.slice(across + 1);
  if (sure.length === 0) return undefined;
  return line.slice(sure.at(-CONTEXT_WORDS)?.from ?? sure[0]!.from).replace(/\s+/g, ' ').trim();
}

/** Whether a word runs over a join, or up to the end of what was kept, where it may go on. */
const straddles = (text: string, from: number, to: number, joins: number[]): boolean =>
  joins.some((j) => (j === 0 ? from === 0 : j === text.length ? to === j : from < j && j < to));

function wordsAfter(text: string, at: number, joins: number[]): string | undefined {
  const tail = text.slice(at).trimStart();
  let to = tail.length;
  for (const gap of tail.matchAll(BREAK)) {
    if (gap.index > 0) {
      to = gap.index;
      break;
    }
  }
  const line = tail.slice(0, to);
  if (!OPENING.test(line)) return undefined;
  const offset = text.length - tail.length;
  const all = wordsIn(line);
  const across = all.findIndex((w) => straddles(text, offset + w.from, offset + w.to, joins));
  const sure = across === -1 ? all : all.slice(0, across);
  if (sure.length === 0) return undefined;
  return line.slice(0, sure[Math.min(CONTEXT_WORDS, sure.length) - 1]!.to).replace(/\s+/g, ' ').trim();
}

/** How much of its surroundings a quote keeps. Less means the text ended there. */
const CONTEXT_CHARS = 32;

/**
 * The whole words either side that are on the same line as a passage.
 *
 * One with a line to itself has none, and then it is the next line that tells
 * one heading from another, or failing that the one before. Only one of them,
 * and never half of each: a browser takes its context from a single block.
 */
function beside(lead: string, rest: string): Pick<Landing, 'before' | 'after'> {
  const above = linesOf(lead, 'before');
  const below = linesOf(rest, 'after');
  if (above[0] || below[0]) return { before: above[0], after: below[0] };
  const after = below.find(Boolean);
  return after ? { after } : { before: above.find(Boolean) };
}

/** The whole words of each line of some context, the nearest line first. */
function linesOf(text: string, side: 'before' | 'after'): string[] {
  const lines = text.split(BREAK);
  if (side === 'before') lines.reverse();
  return lines.map((line, i) => {
    const words = wordsIn(line);
    // The far end of it all is where the quote was cut, unless the text ended.
    if (i === lines.length - 1 && text.length >= CONTEXT_CHARS) {
      if (side === 'before') words.shift();
      else words.pop();
    }
    if (words.length === 0) return '';
    const near = side === 'before' ? line.slice(words[0]!.from) : line.slice(0, words.at(-1)!.to);
    return near.replace(/\s+/g, ' ').trim();
  });
}

/** Whether the passage begins or ends part of the way along a line. */
const midLine = (lead: string, rest: string): boolean =>
  hasWord(lead.split(/[\n\r]/).at(-1) ?? '') || hasWord(rest.split(/[\n\r]/)[0] ?? '');

interface Piece {
  from: number;
  to: number;
}

/** Bullets, arrows, the `>>>` of a prompt. An opening bracket or quote may stay. */
const SIGNS = /^[\p{S}\p{Po}\p{Pd}\s]+/u;
/** The link to a heading or a paragraph that a manual puts after it. */
const ANCHOR = /[\s¶§#]+$/;

/**
 * The lines of a passage that have words on them, from the first of the words.
 *
 * The signs around them are in the markup and often not on the page: the arrow
 * of a footnote is hidden and drawn again by the stylesheet, and the sign that
 * links to a paragraph is not there until somebody points at it. A browser
 * asked for one it cannot see finds nothing.
 */
function piecesOf(text: string, from: number, to: number): Piece[] {
  const pieces: Piece[] = [];
  let at = from;
  const take = (end: number) => {
    const line = text.slice(at, end);
    if (!hasWord(line)) return;
    const size = (signs: RegExp) => signs.exec(line)?.[0].length ?? 0;
    pieces.push({ from: at + size(SIGNS), to: end - size(ANCHOR) });
  };
  for (const gap of text.matchAll(BREAK)) {
    if (gap.index <= from || gap.index >= to) continue;
    take(gap.index);
    at = gap.index + gap[0].length;
  }
  take(to);
  return pieces;
}

/**
 * A picture has no words of its own (18). What is kept with it is a caption,
 * an alt text, or whatever was written nearest, cut at a number of characters.
 * So its link aims at the opening of that and at nothing else. An alt text is
 * not drawn on the page and finds nothing, which opens the page at the top.
 * One or two words are left out altogether: *Coffee* would land on the first
 * coffee in the article, which is not the picture.
 */
function nearPicture(snapshot: string): Landing | null {
  const text = cleanPassage(snapshot);
  const words = wordsIn(text);
  if (words.length < ENOUGH || text === UNDESCRIBED) return null;
  return { start: text.slice(0, words[ENDS - 1]?.to ?? text.length) };
}

/** Half of a pair of characters, which is what a cut through an emoji leaves. */
const HALVES = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** `-`, `,` and `&` are syntax inside a text fragment, so they have to go. */
function encode(text: string): string {
  return encodeURIComponent(text.replace(HALVES, ''))
    .replace(/-/g, '%2D')
    .replace(/,/g, '%2C')
    .replace(/&/g, '%26');
}
