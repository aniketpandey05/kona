import { describe, expect, it } from 'vitest';
import { describeQuote, matchApproximately, resolveQuote, searchable } from '../src/core/quote';

function quoteOf(text: string, exact: string, occurrence = 0) {
  let start = -1;
  for (let i = 0; i <= occurrence; i++) start = text.indexOf(exact, start + 1);
  return describeQuote(text, { start, end: start + exact.length });
}

describe('resolveQuote', () => {
  it('finds the quote in unchanged text', () => {
    const text = 'Use docker compose up -d to start the stack.';
    const quote = quoteOf(text, 'docker compose up -d');
    expect(resolveQuote(text, quote)).toEqual({ start: 4, end: 24 });
  });

  it('picks the occurrence whose context matches', () => {
    const text = 'Step one: run the tests. Step two: deploy, then run the tests again.';
    const quote = quoteOf(text, 'run the tests', 1);
    const span = resolveQuote(text, quote)!;
    expect(text.slice(span.start - 13, span.end)).toBe('deploy, then run the tests');
  });

  it('survives text inserted before the quote', () => {
    const original = 'Intro. The key insight is caching. Outro.';
    const quote = quoteOf(original, 'The key insight is caching.');
    const edited = 'A brand new paragraph was added here. ' + original;
    const span = resolveQuote(edited, quote)!;
    expect(edited.slice(span.start, span.end)).toBe('The key insight is caching.');
  });

  it('falls back to whitespace-insensitive matching', () => {
    const original = 'first line\n\n  second   line';
    const quote = quoteOf(original, 'line\n\n  second');
    const rerendered = 'first line second line';
    const span = resolveQuote(rerendered, quote)!;
    expect(rerendered.slice(span.start, span.end)).toBe('line second');
  });

  it('prefers the nearest match when context cannot decide', () => {
    const text = 'ok ok ok ok';
    const quote = { exact: 'ok', prefix: '', suffix: '', start: 6 };
    expect(resolveQuote(text, quote)).toEqual({ start: 6, end: 8 });
  });

  it('returns null when the text is gone', () => {
    const quote = quoteOf('hello brave world', 'brave');
    expect(resolveQuote('hello world', quote)).toBeNull();
  });
});

/**
 * The page changed under the highlight. Before these, a single different
 * character lost the passage for good; the exact passes still run first, so
 * none of this costs anything on a page that has not moved.
 */
describe('resolveQuote, allowing a page to have changed', () => {
  const on = { approximate: true };

  it('survives a typo being fixed in the page', () => {
    const was = 'The pg_upgrade utility performs an in-place upgade with minimal downtime.';
    const now = 'The pg_upgrade utility performs an in-place upgrade with minimal downtime.';
    const quote = quoteOf(was, 'performs an in-place upgade with minimal downtime');
    const span = resolveQuote(now, quote, on)!;
    expect(span).not.toBeNull();
    expect(now.slice(span.start, span.end)).toBe(
      'performs an in-place upgrade with minimal downtime',
    );
  });

  it('survives a word being respelled', () => {
    const was = 'Pick the colour that marks it best, then carry on reading the page.';
    const now = 'Pick the color that marks it best, then carry on reading the page.';
    const quote = quoteOf(was, 'colour that marks it best, then carry on reading');
    const span = resolveQuote(now, quote, on)!;
    expect(now.slice(span.start, span.end)).toContain('color that marks it best');
  });

  it('does none of this unless it is asked to', () => {
    const was = 'The pg_upgrade utility performs an in-place upgade with minimal downtime.';
    const now = 'The pg_upgrade utility performs an in-place upgrade with minimal downtime.';
    const quote = quoteOf(was, 'performs an in-place upgade with minimal downtime');
    expect(resolveQuote(now, quote)).toBeNull();
  });

  it('still refuses text that is simply not there', () => {
    const quote = quoteOf(
      'Postgres 17 changed how the planner handles partitioned tables entirely.',
      'changed how the planner handles partitioned tables',
    );
    expect(resolveQuote('A recipe for sourdough, and what to do with the starter.', quote, on)).toBeNull();
  });

  it('will not guess at a short phrase', () => {
    // Twelve characters with one error matches far too much to be worth placing.
    const quote = quoteOf('we ran the cat command first', 'the cat');
    expect(resolveQuote('we ran the car command first', quote, on)).toBeNull();
  });

  it('uses the surroundings to pick between two near-identical passages', () => {
    // The typo is fixed in both, so both read the same and both are one error
    // away from what was kept. Only the context says which one was highlighted.
    const was = 'In staging we ran the migraton twice. In production we ran the migraton twice.';
    const now = 'In staging we ran the migration twice. In production we ran the migration twice.';
    const quote = quoteOf(was, 'we ran the migraton twice', 1);
    const span = resolveQuote(now, quote, on)!;
    expect(now.slice(span.start, span.end)).toBe('we ran the migration twice');
    expect(now.slice(0, span.start)).toContain('In production');
  });

  it('refuses a near miss that is somewhere else on the page', () => {
    // The footnote that was kept has gone, and the others read almost the same.
    const was = 'One. Archived from the original on 4 May 2021. Retrieved 9 June 2021. Two.';
    const now = 'Six. Archived from the original on 2 May 2024. Read in July that year. Nine.';
    const quote = quoteOf(was, 'Archived from the original on 4 May 2021.');
    expect(resolveQuote(now, quote, on)).toBeNull();
  });

  it('refuses an edit too large to still be the same passage', () => {
    // "twice" to "two times" is six edits in a thirty-seven character quote.
    // Past a point a near match is a different sentence, and a highlight in
    // the wrong place is worse than one that says it could not be placed.
    const was = 'In production we ran the migration twice to be safe.';
    const now = 'In production we ran the migration two times to be safe.';
    const quote = quoteOf(was, 'we ran the migration twice to be safe');
    expect(resolveQuote(now, quote, on)).toBeNull();
  });

  it('reports offsets in the real text, not the collapsed one', () => {
    const was = 'alpha\n\n   the  passage   worth  keeping\n\nomega';
    const now = 'alpha\n\n   the  passage   worth  keepin\n\nomega';
    const quote = quoteOf(was, 'the  passage   worth  keeping');
    const span = resolveQuote(now, quote, on)!;
    expect(now.slice(span.start, span.end)).toBe('the  passage   worth  keepin');
  });
});

/** The words are there. That is not the same as the passage being there. */
describe('a short passage', () => {
  it('is not found where its sentence has gone', () => {
    const was = 'The committee published its report on Monday. Nobody had expected a decision.';
    const quote = quoteOf(was, 'report');
    const now = 'Some said they would report back later. Nobody had expected a decision.';
    expect(resolveQuote(now, quote)).toBeNull();
    expect(resolveQuote(now, quote, { approximate: true })).toBeNull();
  });

  it('is not found at another copy that shares only a few words of its surroundings', () => {
    // A reference list says *Retrieved November* forty times. The one that was
    // kept went with an edit, and the next one along is not it.
    const was = 'OpenAI API. OpenAI. Retrieved November 19, 2023. Archived from the original.';
    const quote = quoteOf(was, 'November');
    const now = 'Report. PostgreSQL.org. Retrieved November 12, 2011. Web Hosting.';
    expect(resolveQuote(now, quote)).toBeNull();
    expect(resolveQuote(now, quote, { approximate: true })).toBeNull();
    // With its own surroundings it comes back, wherever it has moved to.
    const moved = `Report. PostgreSQL.org. Retrieved November 12, 2011. ${was}`;
    const span = resolveQuote(moved, quote)!;
    expect(span.start).toBe(moved.indexOf('November 19'));
  });

  it('is found at its own copy, edited, rather than at another that only shares a few words around it', () => {
    const was =
      'Before anything is ready to go, run the tests with care and watch them. ' +
      'Later on. When the branch is ready to go, run the tests with care and then tag the release.';
    const quote = quoteOf(was, 'run the tests with care', 1);
    // Its own copy gained a word. The other one is word for word, with *ready to go, * and * and * around it.
    const now = was.replace('go, run the tests with care and then', 'go, run the tests with great care and then');
    const span = resolveQuote(now, quote, { approximate: true })!;
    expect(span.start).toBeGreaterThan(now.indexOf('Later on.'));
    // Without the second look it can do no better than what it was asked for.
    expect(resolveQuote(now, quote)!.start).toBe(now.indexOf('run the tests'));
  });

  it('is found while one side of it is still as it was', () => {
    const was = 'The committee published its report on Monday. Nobody had expected a decision.';
    const quote = quoteOf(was, 'report');
    const now = 'In spring the working group issued a report on Monday. Nobody had expected it.';
    const span = resolveQuote(now, quote)!;
    expect(now.slice(span.start, span.end)).toBe('report');
  });

  it('is found where there was hardly anything around it to keep', () => {
    for (const [text, exact] of [
      ['report', 'report'],
      ['A report.', 'report'],
      ['  yes\n', 'yes'],
    ] as const) {
      const quote = quoteOf(text, exact);
      expect(resolveQuote(text, quote)).toEqual({ start: quote.start, end: quote.start + exact.length });
    }
  });

  it('does not mind the page losing the space between its blocks', () => {
    const quote = quoteOf('Q1\n  yes\n', 'yes');
    expect(resolveQuote('Q1yes', quote)).toEqual({ start: 2, end: 5 });
  });

  it('is found on an unchanged page however often the page says it', () => {
    // The right one used to be the 501st place looked at, and only 500 were.
    const rows = Array.from({ length: 900 }, (_, i) => `Row ${i} of the table says yes to item ${i}.`);
    const text = rows.join('\n');
    const quote = quoteOf(text, 'yes', 730);
    expect(resolveQuote(text, quote)).toEqual({ start: quote.start, end: quote.start + 3 });
  });

  it('says nothing about a long one, which is distinctive by itself', () => {
    const exact = 'nobody had expected a decision before the end of the year';
    const quote = quoteOf(`By Monday ${exact}, they said.`, exact);
    const now = `Reports agree that ${exact} or later.`;
    const span = resolveQuote(now, quote)!;
    expect(now.slice(span.start, span.end)).toBe(exact);
  });
});

describe('accents', () => {
  const composed = 'Après le déjeuner, la résumé était prêt. Nächster Müßiggang für später.';
  const apart = composed.normalize('NFD');

  it('are the same accents whichever way the page spells them', () => {
    expect(apart).not.toBe(composed);
    for (const [was, now] of [
      [composed, apart],
      [apart, composed],
    ] as const) {
      const exact = was.slice(was.indexOf('la r'), was.indexOf(' N'));
      const span = resolveQuote(now, quoteOf(was, exact))!;
      expect(now.slice(span.start, span.end)).toBe(exact.normalize(now === apart ? 'NFD' : 'NFC'));
    }
  });

  it('never cut a letter from what sits on it', () => {
    const quote = quoteOf(composed, 'déjeuner, la résumé');
    const span = resolveQuote(apart, quote)!;
    expect(apart.slice(span.start, span.end)).toBe('déjeuner, la résumé'.normalize('NFD'));
  });

  it('come back right among changed spacing and other alphabets', () => {
    const was = 'かがく  とは\n\n  ガラス と 한국어 문장, then  café  au  lait 🎉 here.';
    const now = was.replace(/\s+/g, ' ').normalize('NFD');
    const quote = quoteOf(was, 'ガラス と 한국어 문장, then  café');
    const span = resolveQuote(now, quote)!;
    expect(now.slice(span.start, span.end)).toBe('ガラス と 한국어 문장, then café'.normalize('NFD'));
  });
});

describe('a long passage that was edited inside', () => {
  const on = { approximate: true };
  const SENTENCES = [
    'The first mill on the river was built by two brothers who had come from the coast.',
    'They ground barley in the winter and let the wheel stand idle through the summer.',
    'A fire in the third year took the roof and most of the grain that was stored under it.',
    'The younger brother sold his share and went back to the boats, and was not heard of again.',
    'What stands there today is the second mill, raised on the same stones by the elder.',
  ];
  const before = 'This page is about the valley and the people who lived in it. ';
  const after = ' The road to the mill is open from April. Bring boots, since it floods.';
  const passage = SENTENCES.join(' ');
  const quote = quoteOf(before + passage + after, passage);
  const landsOn = (body: string) => {
    const now = before + body + after;
    const span = resolveQuote(now, quote, on);
    return span && now.slice(span.start, span.end);
  };
  const swap = (i: number, said: string) => SENTENCES.with(i, said).join(' ');

  it('is found again with a sentence put in', () => {
    const body = SENTENCES.toSpliced(2, 0, 'Their flour was sold as far as the capital, by cart.').join(' ');
    expect(landsOn(body)).toBe(body);
  });

  it('is found again with a sentence taken out', () => {
    const body = SENTENCES.toSpliced(2, 1).join(' ');
    expect(landsOn(body)).toBe(body);
  });

  it('is found again with a sentence rewritten', () => {
    const body = swap(2, 'Lightning struck it twice, and after that nobody would insure the place.');
    expect(landsOn(body)).toBe(body);
  });

  it('is found by what is left of it when an end was rewritten', () => {
    const found = landsOn(swap(0, 'Nobody is certain who put up the first of the mills here.'));
    expect(found).toContain(SENTENCES.slice(1).join(' '));
    expect(found!.length).toBeLessThan(passage.length + 40);
  });

  it('is gone when only its first and last sentences are left', () => {
    const body = [
      SENTENCES[0],
      'Every spring the council paints the railings green and counts the ducks.',
      'There is a bench, a map behind glass, and a machine that sells chocolate.',
      'Dogs are welcome on a lead, though not inside the museum or the gift shop.',
      SENTENCES[4],
    ].join(' ');
    expect(landsOn(body)).toBeNull();
  });

  it('is not the paragraph beside it that is about the same thing', () => {
    const similar =
      'The first mill on the river was built by two brothers who had come from the north. ' +
      'It made paper from rags, employed forty people and closed when the railway came. ' +
      'Its chimney was pulled down for the bricks, and the pond behind it was filled in. ' +
      'What stands there today is a car park, laid on the same stones by the council.';
    expect(landsOn(similar)).toBeNull();
  });
});

describe('what looking costs', () => {
  it('is next to nothing for a passage that is not there', () => {
    // It used to read the whole page through once for every difference allowed.
    const page = Array.from({ length: 6000 }, (_, i) => `Entry ${i} is about the number ${i * 7}.`).join(' ');
    const exact = 'An entirely different subject, which this page has never once brought up. '.repeat(4).trim();
    const source = searchable(page);
    source.tidy();
    const began = performance.now();
    for (let i = 0; i < 20; i++) matchApproximately(source, quoteOf(exact, exact));
    expect(performance.now() - began).toBeLessThan(1000);
  });
});
