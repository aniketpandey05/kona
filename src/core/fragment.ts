/**
 * Working out, while the page is still in front of us, what a browser will be
 * able to find later.
 *
 * A link from the library is a text fragment: some words, and the browser
 * looks for them on its own. It is far stricter than Kona's matcher. The words
 * have to sit inside one block, start and stop at the edge of a word, and read
 * the way the page draws them rather than the way the markup spells them. None
 * of that can be recovered from the string a highlight keeps, which runs its
 * blocks together and stops its context in the middle of a word. Links made
 * from that string missed more than half the time on pages nobody had touched.
 *
 * So the live range is read once, at the moment of marking, and the answer is
 * stored on the quote. Everything here was settled by asking a browser, not by
 * reading the specification.
 */

import { INVISIBLE } from './text';
import { DEFAULT_SKIP } from './textIndex';

/**
 * What to put in a text fragment so that a browser lands on the passage.
 *
 * `start` alone is the whole passage. With `end` it is the opening words, and
 * the browser takes everything up to the closing ones. `before` and `after`
 * are there only when the same words appear somewhere else on the page too.
 *
 * An empty `start` is an answer as well: the page says this in an earlier
 * place, and nothing around either of them tells the two apart. A link would
 * go to the wrong one, so there is none.
 */
export interface Landing {
  start: string;
  end?: string;
  before?: string;
  after?: string;
}

interface Word {
  from: number;
  to: number;
}

/** A stretch of text a browser will search in one go, as it is drawn. */
interface Run {
  text: string;
  parts: { node: Text; from: number; to: number; at: number }[];
}

/** Where the passage sits inside one run. */
interface Stretch {
  run: number;
  from: number;
  to: number;
}

/** A passage of this many words is addressed in full, a longer one by its ends. */
const WHOLE = 12;
const ENDS = 6;
/** How far an end may grow, and how much context may be added, to be told apart. */
const LONGEST_END = 24;
const LONGEST_CONTEXT = 8;
/** Six words of Chinese are nine characters, which is not much to look for. */
const SHORTEST_END = 12;
/** Lines of the passage to try and begin at: the same code is often on a page twice. */
const OPENINGS = 20;

export function describeLanding(range: Range, root: Element): Landing | undefined {
  const runs = drawnRuns(root.ownerDocument.body ?? root);
  const all = stretchesOf(range, root, runs);
  const stretches = all.filter((s) => hasWord(runs[s.run]!.text.slice(s.from, s.to)));
  const heads = stretches.length > 0 ? stretches : all.slice(0, 1);
  const tail = heads.at(-1);
  if (!tail) return undefined;

  // From the top, unless the top is a heading every section has. The next
  // block down is in the passage too, and a link to that is a link to this.
  const page = pageOf(runs);
  for (const head of heads.slice(0, OPENINGS)) {
    const landing = aimedAt(page, runs, head, tail);
    if (landing) return landing;
  }
  return { start: '' };
}

/** Null where the browser would go to another copy of the opening words. */
function aimedAt(page: Page, runs: Run[], head: Stretch, tail: Stretch): Landing | null {
  const one = head.run === tail.run;
  const opening = runs[head.run]!.text;
  const closing = runs[tail.run]!.text;
  const openingWords = wordsNear(opening, head);
  const closingWords = one ? openingWords : wordsNear(closing, tail);
  // Outwards, never inwards: half a word is not something a browser can find.
  let from = widened(openingWords, head.from, 'from');
  const to = widened(closingWords, tail.to, 'to');
  const inside = (words: Word[], a: number, b: number) =>
    words.filter((w) => w.from >= a && w.to <= b);

  // Where the opening has to stop and the closing has to begin, at the latest.
  const limit = one ? to : widened(openingWords, head.to, 'to');
  let startWords = inside(openingWords, from, limit);
  if (from === 0 && startWords.length > 1 && hasDropCap(runs[head.run]!)) {
    startWords = startWords.slice(1);
    from = startWords[0]!.from;
  }
  if (one && startWords.length <= WHOLE) {
    const start = opening.slice(from, to);
    const context = tellApart(page, runs, head.run, from, to, openingWords, true);
    return context && { start, ...context };
  }

  let startTo = limit;
  for (let n = ENDS; n <= LONGEST_END && n < startWords.length; n++) {
    const stop = startWords[n - 1]!.to;
    if (stop - from < SHORTEST_END) continue;
    startTo = stop;
    if (placesOf(page, opening.slice(from, stop), 2).length < 2) break;
  }
  const start = opening.slice(from, startTo);
  const context = tellApart(page, runs, head.run, from, startTo, openingWords, false);
  if (!context) return null;
  // The opening grew until it was the whole passage.
  if (one && startTo >= to) return { start, ...context };

  // The browser stops at the first place the closing words appear after the
  // opening ones, so they have to be told apart only from what lies between.
  const endsAt = placeOf(page, runs, tail.run, to);
  const opensAt = placeOf(page, runs, head.run, startTo);
  const stopsHere = (words: string) =>
    page.text.indexOf(fold(words), opensAt) + fold(words).length === endsAt;
  let endFrom = one ? startTo : widened(closingWords, tail.from, 'from');
  const endWords = inside(closingWords, endFrom, to);
  for (let n = ENDS; n <= LONGEST_END && n < endWords.length; n++) {
    const begin = endWords[endWords.length - n]!.from;
    if (to - begin < SHORTEST_END) continue;
    endFrom = begin;
    if (stopsHere(closing.slice(begin, to))) break;
  }
  const end = closing.slice(endFrom, to).trim();
  return end ? { start, end, ...context } : { start, ...context };
}

/**
 * The words either side that single this copy out from the others.
 *
 * As few as will do it, because every word of context is one more thing that
 * has to be unchanged for the link to work. What comes before is tried first:
 * it is the only kind that helps when the passage is addressed by its ends,
 * since the browser settles on an opening before it looks at anything after
 * the close.
 *
 * They come from the passage's own block while there are any. A cell that says
 * *Yes* has nothing else in it, and then it is the block beside it that tells
 * one *Yes* from the next. A browser allows that, as long as the context does
 * not itself run over an edge. Null where nothing tells the copies apart and
 * this is not the first of them, which is the one a browser would go to.
 */
function tellApart(
  page: Page,
  runs: Run[],
  run: number,
  from: number,
  to: number,
  words: Word[],
  whole: boolean,
): Pick<Landing, 'before' | 'after'> | null {
  const { text } = runs[run]!;
  const places = placesOf(page, text.slice(from, to));
  if (places.length < 2) return {};
  // Each a word longer than the one before it.
  const lead = words
    .filter((w) => w.to <= from)
    .slice(-LONGEST_CONTEXT)
    .reverse()
    .map((w) => text.slice(w.from, from).trim());
  const follow = words
    .filter((w) => w.from >= to)
    .slice(0, LONGEST_CONTEXT)
    .map((w) => text.slice(to, w.to).trim());
  const above = from === 0 ? closingOf(runs[run - 1]?.text) : [];
  const below = to === text.length ? openingOf(runs[run + 1]?.text) : [];
  const most = lead.at(-1) ?? above.at(-1) ?? '';

  const tries: [string, string][] = [
    ...lead.map((said): [string, string] => [said, '']),
    ...(whole ? follow.map((said): [string, string] => ['', said]) : []),
    ...above.map((said): [string, string] => [said, '']),
    ...(whole ? below.map((said): [string, string] => ['', said]) : []),
    ...(whole && most ? [...follow, ...below].map((said): [string, string] => [most, said]) : []),
  ];
  const found = tries.find(([before, after]) => isOnly(page, places, fold(before), fold(after)));
  if (!found) return places[0]!.from === placeOf(page, runs, run, from) ? {} : null;
  const [before, after] = found;
  return { ...(before ? { before } : {}), ...(after ? { after } : {}) };
}

/** The last words of the block before, and the first of the one after. */
function closingOf(text = ''): string[] {
  const near = text.slice(-200);
  const words = wordsIn(near).slice(near.length < text.length ? 1 : 0);
  return words.slice(-LONGEST_CONTEXT).reverse().map((w) => near.slice(w.from).trim());
}

function openingOf(text = ''): string[] {
  return wordsIn(text.slice(0, 200))
    .slice(0, LONGEST_CONTEXT)
    .map((w) => text.slice(0, w.to));
}

interface Page {
  /** Every run, folded the way a browser compares, one to a line. */
  text: string;
  starts: number[];
}

function pageOf(runs: Run[]): Page {
  const starts: number[] = [];
  const lines: string[] = [];
  let at = 0;
  for (const run of runs) {
    const line = fold(run.text);
    starts.push(at);
    lines.push(line);
    at += line.length + 1;
  }
  return { text: lines.join('\n'), starts };
}

/** Where in that text an offset into one of the runs is. */
const placeOf = (page: Page, runs: Run[], run: number, offset: number): number =>
  page.starts[run]! + fold(runs[run]!.text.slice(0, offset)).length;

/** The places on the page that say this, or as many of them as matter. */
function placesOf(page: Page, words: string, most = Infinity): Word[] {
  const { text } = page;
  const needle = fold(words).trim();
  const places: Word[] = [];
  if (!needle) return places;
  for (let from = text.indexOf(needle); from !== -1; from = text.indexOf(needle, from + 1)) {
    const to = from + needle.length;
    if (isInWord(text, from) || isInWord(text, to)) continue;
    places.push({ from, to });
    if (places.length === most) break;
  }
  return places;
}

/**
 * Whether no more than one of these places has this on either side of it.
 *
 * A browser does not care whether an edge comes between the two, so *204* in
 * one cell and *No Content* in the next are the same to it as *204 No Content*
 * in the list at the top of the page.
 */
function isOnly({ text }: Page, places: Word[], before: string, after: string): boolean {
  let found = 0;
  for (const { from, to } of places) {
    let a = from;
    let b = to;
    while (text[a - 1] === ' ' || text[a - 1] === '\n') a--;
    while (text[b] === ' ' || text[b] === '\n') b++;
    if (!text.endsWith(before, a) || !text.startsWith(after, b)) continue;
    if (isInWord(text, a - before.length) || isInWord(text, b + after.length)) continue;
    if (++found > 1) return false;
  }
  return true;
}

/** Letters that stand next to each other without making one word of it. */
export const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const LETTER = /[\p{L}\p{N}_]/u;

/** Whether a place falls inside a word, where a browser would not stop. */
function isInWord(text: string, at: number): boolean {
  const left = text[at - 1] ?? '';
  const right = text[at] ?? '';
  return LETTER.test(left) && LETTER.test(right) && !UNSPACED.test(left) && !UNSPACED.test(right);
}

/** A browser ignores capitals, accents and the shape of a quotation mark here. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(INVISIBLE, '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase()
    .replace(/ς/g, 'σ');
}

// Words.

let segmenter: Intl.Segmenter | undefined;

/**
 * Where the words are, by the same rules a browser uses to decide whether a
 * match starts and stops on one. Chinese, Japanese and Thai put nothing
 * between their words, so spaces are only the answer where there is no better.
 */
export function wordsIn(text: string): Word[] {
  if (typeof Intl.Segmenter !== 'function') {
    return [...text.matchAll(/[\p{L}\p{N}\p{M}_]+/gu)].map((found) => ({
      from: found.index,
      to: found.index + found[0].length,
    }));
  }
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' });
  const words: Word[] = [];
  for (const { segment, index, isWordLike } of segmenter.segment(text)) {
    if (isWordLike) words.push({ from: index, to: index + segment.length });
  }
  return words;
}

export const hasWord = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

/** The words of a run around a stretch of it: one block can be a whole book. */
function wordsNear(text: string, near: { from: number; to: number }): Word[] {
  const reach = 400;
  let from = Math.max(0, near.from - reach);
  let to = Math.min(text.length, near.to + reach);
  while (from > 0 && text[from - 1] !== ' ' && near.from - from < 2 * reach) from--;
  while (to < text.length && text[to] !== ' ' && to - near.to < 2 * reach) to++;
  return wordsIn(text.slice(from, to)).map((w) => ({ from: w.from + from, to: w.to + from }));
}

function widened(words: Word[], at: number, side: 'from' | 'to'): number {
  return words.find((w) => w.from < at && at < w.to)?.[side] ?? at;
}

// The page as it is drawn.

type Kind = 'hidden' | 'inline' | 'box' | 'block' | 'line';

/** Never drawn as text, whatever the stylesheet says about them. */
const HIDDEN = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'HEAD', 'TITLE']);
/** Drawn, but not as text a browser searches. The words either side do not meet. */
const OBJECTS = new Set([
  'IMG', 'SVG', 'PICTURE', 'VIDEO', 'AUDIO', 'CANVAS', 'IFRAME', 'OBJECT', 'EMBED',
  'INPUT', 'TEXTAREA', 'SELECT', 'METER', 'PROGRESS', 'MATH',
]);
/** For a document with no stylesheet to ask, which is what a test has. */
const INLINE =
  /^(A|ABBR|B|BDI|BDO|CITE|CODE|DATA|DEL|DFN|EM|FONT|I|INS|KBD|LABEL|MARK|Q|S|SAMP|SMALL|SPAN|STRONG|SUB|SUP|TIME|U|VAR|WBR|TT|BIG|STRIKE|NOBR|.+-.+)$/;

function styleOf(el: Element): CSSStyleDeclaration | null {
  return el.ownerDocument.defaultView?.getComputedStyle(el) ?? null;
}

function kindOf(el: Element, style: CSSStyleDeclaration | null): Kind {
  const tag = el.tagName.toUpperCase();
  if (HIDDEN.has(tag) || el.hasAttribute('data-kona-ui')) return 'hidden';
  if (tag === 'BR') return 'line';
  const display = style?.display || (INLINE.test(tag) ? 'inline' : 'block');
  if (display === 'none') return 'hidden';
  if (OBJECTS.has(tag)) return 'box';
  // A float or an absolutely placed element says `block` here whatever it was
  // written as, which is right: it is not part of the line any more.
  if (display === 'inline' || display === 'contents') return 'inline';
  return /^(inline-|ruby|inline math|math)/.test(display) ? 'box' : 'block';
}

/**
 * A first letter set large and floated is not in the same line as its word as
 * far as a browser's search goes, and *Glass* finds nothing.
 */
function hasDropCap(run: Run): boolean {
  const node = run.parts[0]!.node;
  let el = node.parentElement;
  while (el && kindOf(el, styleOf(el)) === 'inline') el = el.parentElement;
  if (!el) return false;
  const float = el.ownerDocument.defaultView?.getComputedStyle(el, '::first-letter').float;
  return !!float && float !== 'none' && float !== styleOf(el)?.float;
}

/** Line breaks and double spaces survive here, and nothing matches across them. */
const keepsSpace = (el: Element, style: CSSStyleDeclaration | null): boolean =>
  style?.whiteSpace ? !/^(normal|nowrap)/.test(style.whiteSpace) : el.closest('pre') !== null;

/**
 * Every stretch of text on the page that a browser would search as one.
 *
 * All of it, buttons and hidden labels included, because the browser looks
 * through all of it and stops at the first place that fits.
 */
function drawnRuns(body: Element): Run[] {
  const runs: Run[] = [];
  let raw = '';
  let parts: Run['parts'] = [];
  const close = () => {
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim().replace(/\s+/g, ' ');
    if (text) runs.push({ text, parts: parts.map((p) => ({ ...p, at: p.at - lead })) });
    raw = '';
    parts = [];
  };
  const take = (node: Text, from: number, to: number) => {
    if (to <= from) return;
    parts.push({ node, from, to, at: raw.length });
    raw += node.data.slice(from, to);
  };
  const visit = (el: Element) => {
    const style = styleOf(el);
    const kind = kindOf(el, style);
    if (kind === 'hidden') return;
    if (kind !== 'inline') close();
    if (kind === 'line' || OBJECTS.has(el.tagName.toUpperCase())) return;
    const visible = !style?.visibility || style.visibility === 'visible';
    const kept = keepsSpace(el, style);
    for (let child = el.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === Node.ELEMENT_NODE) visit(child as Element);
      else if (child.nodeType === Node.TEXT_NODE && visible) {
        const node = child as Text;
        let from = 0;
        if (kept) {
          for (const gap of node.data.matchAll(/[\n\r\t]| {2,}/g)) {
            take(node, from, gap.index);
            close();
            from = gap.index + gap[0].length;
          }
        }
        take(node, from, node.data.length);
      }
    }
    if (kind !== 'inline') close();
  };
  visit(body);
  close();
  return runs;
}

/** The parts of each run that the range covers, in the order they are read. */
function stretchesOf(range: Range, root: Element, runs: Run[]): Stretch[] {
  const taken = new Map<Text, { from: number; to: number }>();
  for (const each of textIn(range, root)) taken.set(each.node, each);

  const found: Stretch[] = [];
  runs.forEach((run, i) => {
    let raw = '';
    let from = Infinity;
    let to = -1;
    for (const part of run.parts) {
      const here = taken.get(part.node);
      raw += part.node.data.slice(part.from, part.to);
      if (!here) continue;
      const a = Math.max(here.from, part.from);
      const b = Math.min(here.to, part.to);
      if (b <= a) continue;
      from = Math.min(from, part.at + a - part.from);
      to = Math.max(to, part.at + b - part.from);
    }
    if (to < 0) return;
    // Offsets so far are into the text as it was written. The run holds it as
    // it is drawn, with every stretch of space made into one.
    raw = raw.trimStart();
    const drawn = (offset: number) => raw.slice(0, Math.max(0, offset)).replace(/\s+/g, ' ').length;
    let a = drawn(from);
    let b = Math.min(drawn(to), run.text.length);
    while (a < b && run.text[a] === ' ') a++;
    while (b > a && run.text[b - 1] === ' ') b--;
    if (b > a) found.push({ run: i, from: a, to: b });
  });
  return found;
}

/** The text nodes a range covers, and how much of each, skipping what Kona skips. */
function* textIn(range: Range, root: Element): Generator<{ node: Text; from: number; to: number }> {
  const { startContainer, startOffset, endContainer, endOffset } = range;
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = startContainer;
  if (startContainer.nodeType !== Node.TEXT_NODE || !root.contains(startContainer)) {
    const child = startContainer.childNodes[startOffset];
    walker.currentNode = root.contains(child ?? startContainer) ? (child ?? startContainer) : root;
    node = walker.currentNode.nodeType === Node.TEXT_NODE ? walker.currentNode : walker.nextNode();
    // Before the range, or under a container the range starts past the end of.
    while (node && !range.intersectsNode(node)) {
      if (range.comparePoint(node, 0) > 0) return;
      node = walker.nextNode();
    }
  } else {
    walker.currentNode = startContainer;
  }
  for (; node && range.intersectsNode(node); node = walker.nextNode()) {
    const text = node as Text;
    const hit = text.parentElement?.closest(DEFAULT_SKIP);
    if (hit && root.contains(hit)) continue;
    const from = text === startContainer ? startOffset : 0;
    const to = text === endContainer ? Math.min(endOffset, text.data.length) : text.data.length;
    if (to > from) yield { node: text, from, to };
  }
}

// Reading it back.

/**
 * The passage as somebody would read it out.
 *
 * Markup with no spaces in it runs its blocks together, so a row of a table
 * was kept as *Adults500 mgevery eight hours*. That string is what the matcher
 * needs, and it must not change: every offset and every highlight already kept
 * is measured against it (26a). This is the other copy, the one the library
 * shows and an export writes, with a space where one block, cell or line ends
 * and the next begins.
 */
export function readableText(range: Range, root: Element): string {
  let said = '';
  let last: Text | null = null;
  for (const { node, from, to } of textIn(range, root)) {
    if (last && separated(last, node, root)) said += ' ';
    said += node.data.slice(from, to);
    last = node;
  }
  return said.replace(/\s+/g, ' ').trim();
}

/** Whether a line ends, or a block does, somewhere between two pieces of text. */
function separated(a: Text, b: Text, root: Element): boolean {
  const breaks = (el: Element) => {
    const kind = kindOf(el, styleOf(el));
    return kind === 'line' || kind === 'block';
  };
  for (let up = a.parentElement; up && !up.contains(b); up = up.parentElement) {
    if (breaks(up)) return true;
  }
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  walker.currentNode = a;
  for (let node = walker.nextNode(); node && node !== b; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE && breaks(node as Element)) return true;
  }
  return false;
}
