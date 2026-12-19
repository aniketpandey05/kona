import { describe, expect, it } from 'vitest';
import { linkToMark } from '../src/core/link';
import type { Mark } from '../src/core/types';

function mark(over: Partial<Mark> = {}): Mark {
  return {
    id: 'a',
    site: 'web',
    pageId: 'c',
    pageTitle: 'An article',
    url: 'https://example.com/post',
    label: '',
    color: 'yellow',
    snapshot: 'the quick brown fox',
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

const quote = (over: Partial<NonNullable<Mark['quote']>> = {}) => ({
  exact: 'the quick brown fox',
  prefix: '',
  suffix: '',
  start: 0,
  ...over,
});

describe('linkToMark', () => {
  it('addresses the passage with a text fragment', () => {
    expect(linkToMark(mark({ quote: quote() }))).toBe(
      'https://example.com/post#:~:text=the%20quick%20brown%20fox',
    );
  });

  it('falls back to the snapshot when there is no quote', () => {
    expect(linkToMark(mark())).toContain('#:~:text=the%20quick%20brown%20fox');
  });

  it('carries context so a repeated phrase lands on the right one', () => {
    // Worked out on the page (`fragment.ts`), where whole words can be had.
    const landing = { start: 'the quick brown fox', before: 'and then suddenly', after: 'jumped over' };
    const link = linkToMark(mark({ quote: quote({ landing }) }));
    expect(link).toContain('text=and%20then%20suddenly-,the%20quick%20brown%20fox,-jumped%20over');
  });

  it('never makes context out of the strings a quote keeps', () => {
    // They are cut at a number of characters. This used to drop the first word
    // of three or more and hope, and half the links it made found nothing.
    const link = linkToMark(
      mark({ quote: quote({ prefix: 'ne two three four five six ', suffix: ' jumped ov' }) }),
    );
    expect(link).toBe('https://example.com/post#:~:text=the%20quick%20brown%20fox');
  });

  it('addresses a long passage by its ends so the middle can change', () => {
    const words = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen';
    const long = `${words} fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two`;
    const link = linkToMark(mark({ quote: quote({ exact: long }) }));
    expect(link).toContain('text=one%20two%20three%20four%20five%20six%20seven%20eight%20nine%20ten,');
    expect(link).toMatch(/,fifteen%20sixteen.*twenty%2Dtwo$/);
    // A line of up to twenty words is one opening: the more of it, the less likely it opens something else.
    const line = linkToMark(mark({ quote: quote({ exact: words }) }));
    expect(line).toContain(`text=${encodeURIComponent(words)}`);
  });

  it('escapes the characters that are syntax inside a fragment', () => {
    const link = linkToMark(mark({ quote: quote({ exact: 'well-known, and & true' }) }));
    expect(link).toContain('%2D');
    expect(link).toContain('%2C');
    expect(link).toContain('%26');
  });

  it('leaves the url alone when there is nothing to point at', () => {
    expect(linkToMark(mark({ snapshot: '   ' }))).toBe('https://example.com/post');
  });
});

describe('text that came from a share sheet', () => {
  const ZWSP = String.fromCharCode(0x200b);
  const NBSP = String.fromCharCode(0x00a0);
  const SOFT_HYPHEN = String.fromCharCode(0x00ad);

  const fragmentOf = (exact: string) =>
    decodeURIComponent(linkToMark(mark({ quote: quote({ exact }) })).split('text=')[1] ?? '');

  it('drops zero-width characters, which can never match', () => {
    expect(fragmentOf(`the quick${ZWSP} brown fox`)).toBe('the quick brown fox');
  });

  it('drops soft hyphens, which justified text is full of', () => {
    expect(fragmentOf(`the qu${SOFT_HYPHEN}ick brown fox`)).toBe('the quick brown fox');
  });

  it('turns a non-breaking space into an ordinary one', () => {
    expect(fragmentOf(`the quick${NBSP}brown fox`)).toBe('the quick brown fox');
  });

  it('unwraps the quotation marks an app put around the selection', () => {
    expect(fragmentOf('“the quick brown fox”')).toBe('the quick brown fox');
    expect(fragmentOf('"the quick brown fox"')).toBe('the quick brown fox');
  });

  it('drops the ellipsis a truncating app appends', () => {
    expect(fragmentOf('the quick brown fox…')).toBe('the quick brown fox');
    expect(fragmentOf('the quick brown fox...')).toBe('the quick brown fox');
  });

  // Every rule above only ever shortens the needle, and a fragment matches any
  // substring, so cleaning can make a match more likely but never less.
  it('leaves an already-clean quote untouched', () => {
    expect(fragmentOf('the quick brown fox')).toBe('the quick brown fox');
  });

  it('still gives up when there was nothing but noise', () => {
    expect(linkToMark(mark({ snapshot: `${ZWSP}${NBSP}`, quote: undefined }))).toBe(
      'https://example.com/post',
    );
  });
});

describe('links from somebody else’s data', () => {
  // Highlights arrive from backup files and shared spaces, so the URL is not
  // ours. These end up as hrefs and inside exported Markdown.
  it('gives no link to a scheme a text fragment cannot mean anything in', () => {
    expect(linkToMark(mark({ url: 'javascript:alert(1)' }))).toBe('');
    expect(linkToMark(mark({ url: 'data:text/html,<script>alert(1)</script>' }))).toBe('');
    expect(linkToMark(mark({ url: 'vbscript:msgbox(1)' }))).toBe('');
    expect(linkToMark(mark({ url: 'file:///etc/passwd' }))).toBe('');
  });

  it('gives no link rather than throwing on something that is not a URL', () => {
    expect(linkToMark(mark({ url: '' }))).toBe('');
    expect(linkToMark(mark({ url: 'not a url at all' }))).toBe('');
  });

  it('still links plain http as well as https', () => {
    expect(linkToMark(mark({ url: 'http://example.com/post' }))).toContain('http://example.com/post');
  });
});
