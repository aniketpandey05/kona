/**
 * Text-quote anchoring, as in the W3C Web Annotation model (and Hypothesis):
 * store the highlighted text plus some context on each side, then find the
 * best match again later, even if the surrounding text has shifted.
 *
 * There are four passes, tried in that order, and the order is the point.
 * The first two ask for the passage exactly as it was kept, once as written
 * and once with whitespace collapsed and accents spelled one way, and between
 * them they place almost every highlight almost every time, for the cost of an
 * `indexOf`.
 *
 * The third is for the case those two cannot survive: the page itself changed.
 * Somebody fixed a typo, updated a figure, changed `colour` to `color`. Before
 * this pass existed a single character was enough to lose a highlight for
 * good, which is the one thing Kona promises not to do. So when the exact
 * passes come back with nothing, the passage is looked for again allowing a
 * few differences. That search is much more expensive than an `indexOf`, so it
 * is off by default and `locate.ts` only turns it on once the cheap passes
 * have failed everywhere.
 *
 * The fourth is for a long passage that had a sentence put into it or taken
 * out. Read as one string it is too different to be trusted, while both its
 * ends are still there. So the ends are looked for on their own.
 */

import search, { type Match } from 'approx-string-match';
import type { Landing } from './fragment';
import type { TextSpan } from './textIndex';

export interface TextQuote {
  exact: string;
  prefix: string;
  suffix: string;
  /** Offset where the quote began when created; only used to break ties. */
  start: number;
  /**
   * What a browser will find, for a link out of the library. Worked out from
   * the page at the moment of marking, so a highlight from before Kona did
   * that has none, and `link.ts` makes the best of the strings above.
   */
  landing?: Landing;
}

export interface ResolveOptions {
  /**
   * Allow a match that is close rather than identical. Costs much more than
   * the exact passes, so this is a second attempt rather than a setting.
   */
  approximate?: boolean;
}

/** A place in a text that could be the passage, and how good the case for it is. */
export interface QuoteMatch {
  span: TextSpan;
  /** How many characters of the kept surroundings are still around it. */
  context: number;
  /** How many were kept, which is the most `context` can be. */
  kept: number;
  /**
   * How many of those there was anything to hold against. Less than `kept`
   * where this text simply begins or ends at the passage: what was kept from
   * beyond that came from somewhere else and says nothing either way.
   */
  comparable: number;
  /**
   * Whether the text begins and ends where it did. Always true for a passage
   * kept well inside its text, where the surroundings already say it.
   */
  edges: boolean;
  /** Whether this was the only place it could have been. */
  alone: boolean;
  /** Characters that differ from what was kept. */
  errors: number;
  /** Whether that is enough to land on, going by the passage alone. */
  trusted: boolean;
}

const CONTEXT_CHARS = 32;

/**
 * A passage shorter than this is not distinctive by itself, so finding the
 * words is not finding the passage. Measured on a year and on three years of
 * edits to real articles: once the sentence around a single kept word had
 * gone, the word was found somewhere else twice as often as not.
 */
const SHORT = 40;
/**
 * What a short one needs around it besides. Asking for eight characters turned
 * away about three wrong landings in four, for fewer than one right one in a
 * hundred, and none at all on a page that has not changed.
 */
const ENOUGH_CONTEXT = 8;
/**
 * More for a word or a few, which a page says again and again in its own
 * surroundings: *Retrieved November* in a list of references, *the original on*.
 * On the same edits, eight characters still let a quarter of the single words
 * and short phrases whose sentence had gone land on another copy of them.
 * Asking for these turned away three in four of those for about one right
 * landing in three hundred, and a page that has not changed has all of its
 * surroundings, so loses none.
 */
const A_WORD = 12;
const A_FEW_WORDS = 20;
const contextFor = (length: number): number =>
  length < A_WORD ? 24 : length < A_FEW_WORDS ? 16 : length < SHORT ? ENOUGH_CONTEXT : 0;
/**
 * And when the words are not quite the ones that were kept either, a passage
 * this short needs half of its surroundings. *Archived from the original on*
 * and then a date is on an article forty times over. Without this, fewer
 * than half of such matches were right, and with it nearly all of them are.
 */
const SHORT_AND_CHANGED = 60;

/**
 * How far from the kept passage a match may be and still be the same passage.
 *
 * A rate rather than a count, because ten changed characters mean something
 * different in a sentence than in three pages. The cap keeps a very long quote
 * from being matched by almost anything, and the floor is there because
 * fuzzily matching a short string is how you land on the wrong one: at this
 * rate nothing under 9 characters is allowed a single error, which is about
 * where a phrase stops being distinctive enough to find by itself.
 *
 * Nine, because the budget is `floor(length * 0.12)` and that first reaches 1
 * at nine. The comment said seventeen for a long time, which would have been
 * right at a rate of 0.06, the rate was presumably raised and the sentence
 * left behind. Harmless, and exactly the kind of thing that misleads whoever
 * reads it next.
 */
const MAX_ERROR_RATE = 0.12;
const MAX_ERRORS = 24;

export function describeQuote(text: string, span: TextSpan): TextQuote {
  return {
    exact: text.slice(span.start, span.end),
    prefix: text.slice(Math.max(0, span.start - CONTEXT_CHARS), span.start),
    suffix: text.slice(span.end, span.end + CONTEXT_CHARS),
    start: span.start,
  };
}

export function resolveQuote(
  text: string,
  quote: TextQuote,
  options: ResolveOptions = {},
): TextSpan | null {
  const source = searchable(text);
  const exactly = matchExactly(source, quote);
  const trusted = exactly?.trusted ? exactly : null;
  if (!options.approximate || (trusted && !isDoubtful(trusted))) return trusted?.span ?? null;
  return betterOf(trusted, matchApproximately(source, quote), (match) => match)?.span ?? null;
}

/**
 * Whether the words were found with less than half of what was around them.
 *
 * Then they may be another copy of them, and the passage's own copy, a word
 * changed in it, the one whose surroundings are all still there. A page that
 * has not changed has all of its surroundings, so this costs it nothing.
 */
export function isDoubtful(match: QuoteMatch): boolean {
  return match.context * 2 < match.comparable;
}

/** Of a place found word for word and one found approximately, the one the surroundings say. */
export function betterOf<T>(
  exactly: T | null,
  nearly: T | null,
  of: (found: T) => QuoteMatch,
): T | null {
  if (!exactly || !nearly) return exactly ?? nearly;
  const near = of(nearly);
  return near.context - near.errors > of(exactly).context ? nearly : exactly;
}

// The text.

/** A text to look in, with the tidied form of it made once and only if needed. */
export interface SearchText {
  text: string;
  tidy(): Tidied;
}

export function searchable(text: string): SearchText {
  let tidied: Tidied | null = null;
  return { text, tidy: () => (tidied ??= tidy(text)) };
}

interface Tidied {
  text: string;
  /** A span of the tidied text, put back where it is in the real one. */
  back(span: TextSpan): TextSpan;
}

/** Whitespace that is not already a single ordinary space. */
const LOOSE_SPACE = /\s{2,}|[^\S ]/g;
/** A letter with everything that sits on it, the Korean ones built from parts included. */
const LETTERS = /(?:[\u1100-\u1112][\u1161-\u1175][\u11a8-\u11c2]?|\P{M})\p{M}*|\p{M}+/gu;

/**
 * The text as it reads, rather than as it is spelled.
 *
 * Re-rendered markdown often changes whitespace, and a page can switch between
 * writing é as one character and as an e with an accent after it. Neither shows
 * on screen and both used to lose the highlight. So every run of whitespace
 * becomes one space and every accent is composed.
 *
 * What was changed is kept as a list of joints rather than an offset for every
 * character: most of a page comes through untouched, and walking three hundred
 * thousand characters one at a time, for each highlight, was the greater part
 * of what a lost highlight cost.
 */
function tidy(input: string): Tidied {
  const edits: { from: number; to: number; said: string }[] = [];
  for (const gap of input.matchAll(LOOSE_SPACE)) {
    edits.push({ from: gap.index, to: gap.index + gap[0].length, said: ' ' });
  }
  if (input.normalize('NFC') !== input) {
    for (const stretch of input.matchAll(/[\0-\x7f]?[^\0-\x7f]+/g)) {
      if (stretch[0].normalize('NFC') === stretch[0]) continue;
      for (const letter of stretch[0].matchAll(LETTERS)) {
        const said = letter[0].normalize('NFC');
        if (said === letter[0]) continue;
        const from = stretch.index + letter.index;
        edits.push({ from, to: from + letter[0].length, said });
      }
    }
    edits.sort((a, b) => a.from - b.from);
  }
  if (edits.length === 0) return { text: input, back: (span) => span };

  // Every other stretch is as it was, and the ones between are the edits.
  const here: number[] = [0];
  const there: number[] = [0];
  const pieces: string[] = [];
  let length = 0;
  let at = 0;
  const add = (said: string, until: number) => {
    pieces.push(said);
    length += said.length;
    at = until;
    here.push(length);
    there.push(at);
  };
  for (const edit of edits) {
    add(input.slice(at, edit.from), edit.from);
    add(edit.said, edit.to);
  }
  add(input.slice(at), input.length);

  const stretchAt = (offset: number) => {
    let low = 0;
    let high = here.length - 2;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (here[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  return {
    text: pieces.join(''),
    back(span) {
      const first = stretchAt(span.start);
      const last = stretchAt(span.end - 1);
      return {
        start: first % 2 ? there[first]! : there[first]! + span.start - here[first]!,
        end: last % 2 ? there[last + 1]! : there[last]! + span.end - here[last]!,
      };
    },
  };
}

const tidied = (text: string): string => text.replace(LOOSE_SPACE, ' ').normalize('NFC');

/** The same quote, measured against the tidied text. */
function tidyQuote(quote: TextQuote, was: number, now: number): TextQuote {
  return {
    exact: tidied(quote.exact).trim(),
    prefix: tidied(quote.prefix),
    suffix: tidied(quote.suffix),
    start: Math.round((quote.start * now) / (was || 1)),
  };
}

// Word for word.

/**
 * The passage exactly as it was kept, or with only its whitespace and accents
 * spelled differently.
 *
 * The best place is returned even when it is not `trusted`, because whoever
 * asked may know something this does not: that this is the very message the
 * highlight was made in, for one.
 */
export function matchExactly(source: SearchText, quote: TextQuote): QuoteMatch | null {
  if (!quote.exact) return null;
  const asWritten = bestOf(source.text, quote);
  if (asWritten?.trusted && asWritten.context * 2 >= asWritten.kept) return asWritten;

  const { text, back } = source.tidy();
  const wanted = tidyQuote(quote, source.text.length, text.length);
  if (!wanted.exact || (text === source.text && wanted.exact === quote.exact)) return asWritten;
  const asRead = bestOf(text, wanted);
  if (!asRead || (asWritten && asWritten.context >= asRead.context)) return asWritten;
  return { ...asRead, span: back(asRead.span) };
}

/** Every place the words are, and the one whose surroundings fit best. */
function bestOf(text: string, quote: TextQuote): QuoteMatch | null {
  let best: TextSpan | null = null;
  let bestScore = -Infinity;
  let places = 0;
  for (let at = text.indexOf(quote.exact); at !== -1; at = text.indexOf(quote.exact, at + 1)) {
    places++;
    const span = { start: at, end: at + quote.exact.length };
    const score = contextScore(text, span, quote);
    if (score > bestScore) {
      bestScore = score;
      best = span;
    }
  }
  return best && judged(text, best, quote, 0, places === 1);
}

function judged(
  text: string,
  span: TextSpan,
  quote: TextQuote,
  errors: number,
  alone: boolean,
): QuoteMatch {
  const before = agreeing(text, span.start - 1, quote.prefix, quote.prefix.length - 1, -1);
  const after = agreeing(text, span.end, quote.suffix, 0, 1);
  const context = before.count + after.count;
  const prefix = lengthOf(quote.prefix);
  const suffix = lengthOf(quote.suffix);
  const kept = prefix + suffix;
  const length = quote.exact.trim().length;
  // Letters only: the space between two blocks comes and goes with the markup.
  const letters = (quote.prefix + quote.suffix).replace(/\s+/g, '').length;
  const needed = Math.max(
    Math.min(contextFor(length), letters),
    errors > 0 && length < SHORT_AND_CHANGED ? kept / 2 : 0,
  );
  return {
    span,
    context,
    kept,
    comparable:
      (before.at < 0 ? before.count : prefix) + (after.at >= text.length ? after.count : suffix),
    // A prefix shorter than it might have been means the text began there.
    edges:
      (quote.prefix.length >= CONTEXT_CHARS || (before.all && !text.slice(0, before.at + 1).trim())) &&
      (quote.suffix.length >= CONTEXT_CHARS || (after.all && !text.slice(after.at).trim())),
    alone,
    errors,
    trusted: context >= needed,
  };
}

function contextScore(text: string, span: TextSpan, quote: TextQuote): number {
  // Matching context dominates; distance from the original position (always < 1) only breaks ties.
  const distance = Math.abs(span.start - quote.start) / (text.length + 1);
  return (
    agreeing(text, span.start - 1, quote.prefix, quote.prefix.length - 1, -1).count +
    agreeing(text, span.end, quote.suffix, 0, 1).count -
    distance
  );
}

/**
 * How far two texts agree, walking out from a passage.
 *
 * Space is worth one character however much of it there is, and nothing at all
 * where only one side has it: indentation is the same on every row of a table,
 * so counting it would make any row look like the right one.
 */
function agreeing(text: string, at: number, kept: string, from: number, step: 1 | -1) {
  let i = at;
  let j = from;
  let count = 0;
  while (i >= 0 && i < text.length && j >= 0 && j < kept.length) {
    const here = isSpace(text.charCodeAt(i));
    const there = isSpace(kept.charCodeAt(j));
    if (here || there) {
      if (here && there) count++;
      while (i >= 0 && i < text.length && isSpace(text.charCodeAt(i))) i += step;
      while (j >= 0 && j < kept.length && isSpace(kept.charCodeAt(j))) j += step;
      continue;
    }
    if (text.charCodeAt(i) !== kept.charCodeAt(j)) break;
    i += step;
    j += step;
    count++;
  }
  return { count, at: i, all: j < 0 || j >= kept.length };
}

const lengthOf = (text: string): number => text.replace(/\s+/g, ' ').length;

function isSpace(code: number): boolean {
  if (code < 0x80) return code === 32 || (code >= 9 && code <= 13);
  return code === 0xa0 || (code >= 0x1680 && /\s/.test(String.fromCharCode(code)));
}

// Near enough.

const errorsAllowed = (length: number): number =>
  Math.min(MAX_ERRORS, Math.floor(length * MAX_ERROR_RATE));

/** Whether there is any point in the expensive passes for this one: not for a word or two. */
export function canApproximate(quote: TextQuote): boolean {
  return errorsAllowed(tidied(quote.exact).trim().length) > 0;
}

/**
 * The passage as it is now, rather than as it was kept.
 *
 * A page can say nearly the same sentence twice, so every place that is close
 * enough is a candidate, and the winner is the one whose surroundings still
 * look like the surroundings that were kept. Only a match to be trusted comes
 * back.
 */
export function matchApproximately(source: SearchText, quote: TextQuote): QuoteMatch | null {
  const { text, back } = source.tidy();
  const wanted = tidyQuote(quote, source.text.length, text.length);
  const allowed = errorsAllowed(wanted.exact.length);
  if (allowed < 1) return null;

  // A difference costs what a character of matching surroundings is worth, so
  // the passage's own copy with a word changed in it beats another copy that
  // is word for word and stands among other words.
  let best: Match | null = null;
  let bestScore = -Infinity;
  const matches = near(text, wanted.exact, allowed);
  for (const match of matches) {
    const score = contextScore(text, match, wanted) - match.errors;
    if (score > bestScore) {
      bestScore = score;
      best = match;
    }
  }
  const fewest = Math.min(...matches.map((match) => match.errors));
  const alone = matches.filter((match) => match.errors === fewest).length === 1;
  const found = best
    ? judged(text, withoutSpace(text, best), wanted, best.errors, alone)
    : matchByEnds(text, wanted);
  return found?.trusted ? { ...found, span: back(found.span) } : null;
}

function withoutSpace(text: string, { start, end }: TextSpan): TextSpan {
  while (start < end && isSpace(text.charCodeAt(start))) start++;
  while (end > start && isSpace(text.charCodeAt(end - 1))) end--;
  return { start, end };
}

/**
 * `search`, over only the parts of the text that could hold a match.
 *
 * Cut the passage into one more piece than the differences it is allowed, and
 * at least one piece has to be there untouched. So the pieces are looked for
 * first, which is an `indexOf` each, and the real search reads only around the
 * places they turned up. It finds the closest match in each of those places,
 * which is what reading everything would find and more: a place with a
 * difference or two is not dropped for another with none. A passage that is
 * simply gone costs next to nothing.
 */
function near(text: string, wanted: string, allowed: number): Match[] {
  const size = Math.floor(wanted.length / (allowed + 1));
  const reach = wanted.length + allowed;
  const places: number[] = [];
  for (let i = 0; i <= allowed; i++) {
    const offset = i * size;
    const piece = wanted.slice(offset, i === allowed ? undefined : offset + size);
    for (let at = text.indexOf(piece); at !== -1; at = text.indexOf(piece, at + 1)) {
      places.push(at - offset - allowed);
      // So common a piece that there is nothing to leave out.
      if (places.length * reach > text.length * 2) return search(text, wanted, allowed);
    }
  }
  places.sort((a, b) => a - b);

  // The closest in each place, not only the closest anywhere: a copy said word
  // for word in another paragraph is not the passage, edited, in its own.
  const matches: Match[] = [];
  for (let i = 0; i < places.length; ) {
    const from = Math.max(0, places[i]!);
    let to = places[i]! + reach + allowed;
    while (++i < places.length && places[i]! <= to) to = places[i]! + reach + allowed;
    for (const each of search(text.slice(from, to), wanted, allowed)) {
      matches.push({ start: each.start + from, end: each.end + from, errors: each.errors });
    }
  }
  return matches;
}

// By its two ends.

/** Shorter than this and the two ends are most of the passage anyway. */
const LONG = 120;
const END = 64;
/** Places to try each end at, and how much of the passage may be given up by it. */
const END_PLACES = 6;
const GIVEN_UP = 0.4;
/** How much the stretch may have shrunk or grown, with room for a sentence besides. */
const SHORTEST = 0.5;
const LONGEST = 2;
const A_SENTENCE = 200;
/** How much of it has to be the same words, with its surroundings there and without. */
const ALIKE = 0.5;
const ALIKE_ALONE = 0.9;
const SAMPLES = 24;
const SAMPLE = 16;
const CROWDED = 0.3;

/**
 * A long passage that had a sentence added, dropped or rewritten inside it.
 *
 * The cap on differences is right for one string and it is what loses these:
 * one new sentence is sixty characters and the cap is twenty-four. So the
 * opening and the closing are looked for separately, each allowed its own few
 * differences, and the passage is the stretch between them, provided they come
 * in order, about as far apart as they were, and what lies between is still
 * mostly the same words. An end that was itself rewritten is given up a piece
 * at a time, and the highlight covers what is left.
 *
 * That last condition is what keeps a paragraph that merely opens and closes
 * like this one from being taken for it. On one and on three years of edits to
 * real articles this found 150 paragraphs the cap had lost, and put none of
 * them in the wrong place.
 */
function matchByEnds(text: string, wanted: TextQuote): QuoteMatch | null {
  const { exact } = wanted;
  if (exact.length < LONG) return null;
  const longest = exact.length * LONGEST + A_SENTENCE;
  const around = crowdedWith(text, exact, longest);
  if (!around) return null;
  const from = Math.max(0, around.start - longest);
  const area = text.slice(from, around.end + longest);

  const size = Math.min(END, Math.floor(exact.length / 2));
  const spare = Math.round((exact.length - size) * GIVEN_UP);
  const places = Array.from({ length: END_PLACES }, (_, i) => Math.round((spare * i) / (END_PLACES - 1)));
  const lookFor = (at: number) => search(area, exact.slice(at, at + size), errorsAllowed(size));
  const openings = places.map((trim) => ({ trim, at: lookFor(trim) }));
  const closings = places.map((trim) => ({ trim, at: lookFor(exact.length - trim - size) }));

  // The most of the passage first, so nothing is given up that is still there.
  const pairs = openings
    .flatMap((opening) => closings.map((closing) => ({ opening, closing })))
    .filter(({ opening, closing }) => opening.trim + closing.trim <= spare)
    .sort((a, b) => a.opening.trim + a.closing.trim - b.opening.trim - b.closing.trim);
  for (const { opening, closing } of pairs) {
    const kept = exact.slice(opening.trim, exact.length - closing.trim);
    let best: QuoteMatch | null = null;
    let bestScore = 0;
    for (const a of opening.at) {
      for (const b of closing.at) {
        const length = b.end - a.start;
        if (b.start < a.start || length < kept.length * SHORTEST || length > longest) continue;
        const found = { start: a.start + from, end: b.end + from };
        const span = withoutSpace(text, regrown(text, found, exact, opening.trim, closing.trim));
        const same = alike(kept, text.slice(span.start, span.end));
        const match = judged(text, span, wanted, a.errors + b.errors, true);
        if (same < (match.context < ENOUGH_CONTEXT ? ALIKE_ALONE : ALIKE)) continue;
        const score = same * 2 * CONTEXT_CHARS + match.context;
        if (score <= bestScore) continue;
        bestScore = score;
        best = match;
      }
    }
    if (best) return best;
  }
  return null;
}

const LETTER = /[\p{L}\p{N}\p{M}]/u;
/** What is left of a word, and no more: an alphabet without spaces is let be. */
const REST_OF_WORD = /^[\p{L}\p{N}\p{M}]{1,24}(?![\p{L}\p{N}\p{M}])/u;
const START_OF_WORD = /(?<![\p{L}\p{N}\p{M}])[\p{L}\p{N}\p{M}]{1,24}$/u;
/** The end of the sentence before, which belongs to that one. */
const CLOSERS = /^[\s.,;:!?)\]}"”’»]+/;

/**
 * What was given up of an end, taken back as far as it is still there.
 *
 * Giving up goes by a number of characters, which stops in the middle of a
 * word as often as not. So from there it walks out again for as long as the
 * two agree, and then comes back to the edge of a word.
 */
function regrown(
  text: string,
  { start, end }: TextSpan,
  exact: string,
  head: number,
  tail: number,
): TextSpan {
  while (head > 0 && start > 0 && text[start - 1] === exact[head - 1]) {
    head--;
    start--;
  }
  while (tail > 0 && end < text.length && text[end] === exact[exact.length - tail]) {
    tail--;
    end++;
  }
  const without = (cut: RegExp, from: number, to: number) =>
    cut.exec(text.slice(from, to))?.[0].length ?? 0;
  if (head > 0) {
    if (LETTER.test(text[start - 1] ?? '')) start += without(REST_OF_WORD, start, start + 32);
    start += without(CLOSERS, start, start + 32);
  }
  if (tail > 0 && LETTER.test(text[end] ?? '')) end -= without(START_OF_WORD, end - 32, end);
  return { start, end };
}

/**
 * The part of the text that holds the most of a passage, if any part does.
 *
 * A couple of dozen short samples, looked for word for word. Where the passage
 * is gone hardly any turn up and that is the end of it, which is what makes a
 * paragraph nobody can find cheap to go on not finding.
 */
function crowdedWith(text: string, exact: string, width: number): TextSpan | null {
  const count = Math.min(SAMPLES, Math.floor(exact.length / SAMPLE));
  const places: { at: number; which: number }[] = [];
  for (let which = 0; which < count; which++) {
    const from = Math.round((which * (exact.length - SAMPLE)) / (count - 1));
    const sample = exact.slice(from, from + SAMPLE);
    for (let at = text.indexOf(sample); at !== -1; at = text.indexOf(sample, at + 1)) {
      places.push({ at, which });
    }
  }
  places.sort((a, b) => a.at - b.at);

  const inside = new Map<number, number>();
  let best: TextSpan | null = null;
  let most = Math.max(1, Math.ceil(count * CROWDED) - 1);
  let first = 0;
  for (const place of places) {
    inside.set(place.which, (inside.get(place.which) ?? 0) + 1);
    while (place.at - places[first]!.at > width) {
      const gone = places[first++]!.which;
      const left = inside.get(gone)! - 1;
      if (left) inside.set(gone, left);
      else inside.delete(gone);
    }
    if (inside.size <= most) continue;
    most = inside.size;
    best = { start: places[first]!.at, end: place.at + SAMPLE };
  }
  return best;
}

/** How much of one text is in another, by the runs of six characters they share. */
function alike(kept: string, found: string): number {
  const run = 6;
  const there = new Set<string>();
  for (let i = 0; i + run <= found.length; i++) there.add(found.slice(i, i + run));
  const all = kept.length - run + 1;
  let same = 0;
  for (let i = 0; i < all; i++) if (there.has(kept.slice(i, i + run))) same++;
  return same / all;
}
