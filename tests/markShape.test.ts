import { describe, expect, it } from 'vitest';
import { readBackup } from '../src/core/backup';
import { linkToMark } from '../src/core/link';
import { readMark, readMarks } from '../src/core/markShape';
import { penOf } from '../src/core/pens';
import { siteLabel } from '../src/core/sites';
import { countTags } from '../src/core/tags';
import type { Mark } from '../src/core/types';

/** Everything a highlight can carry, so that dropping one of them is noticed. */
const whole = (): Mark =>
  ({
    id: 'm1',
    site: 'chatgpt',
    pageId: 'c1',
    pageTitle: 'Upgrading Postgres',
    conversationId: 'c1',
    conversationTitle: 'Upgrading Postgres',
    url: 'https://chatgpt.com/c/c1',
    message: { messageId: 'msg-1', role: 'assistant', index: 3, fingerprint: 'abc' },
    quote: {
      exact: 'Link mode is faster',
      prefix: 'in practice ',
      suffix: ', and destructive',
      start: 12,
      landing: { before: 'in practice', after: 'and destructive' },
    },
    label: 'Link mode',
    color: '#14b8a6@45',
    landing: 'lost',
    image: { src: 'https://example.org/a.png', index: 2, width: 640, height: 480, kept: true },
    note: 'rehearse it first',
    order: 4,
    tags: ['postgres', 'upgrade'],
    snapshot: 'Link mode is faster',
    archivedAt: 1700,
    createdAt: 1500,
    updatedAt: 1600,
    // Nothing this copy of Kona knows about: a field a later one added.
    reread: 3,
    shelf: 'later',
    seen: { times: 2, where: 'phone' },
  }) as unknown as Mark;

describe('reading a highlight that came from somewhere else', () => {
  it('keeps everything a whole one has, and what a later Kona added to it', () => {
    expect(readMark(whole())).toEqual(whole());
  });

  it('reads its own answer the same way, or a folder would never settle', () => {
    const odd = { id: 'a', site: 'web', pageId: 'p', snapshot: 'words', tags: [5, 'ok'] };
    expect(readMark(readMark(odd))).toEqual(readMark(odd));
  });

  it.each([
    ['no id', { id: undefined }],
    ['an id that is not words', { id: 7 }],
    ['an empty id', { id: '' }],
    ['no words', { snapshot: undefined }],
    ['words that are not words', { snapshot: { text: 'x' } }],
    ['no site', { site: undefined }],
    ['no page', { pageId: undefined, conversationId: undefined }],
  ])('drops one with %s', (_what, wrong) => {
    expect(readMark({ ...whole(), ...wrong })).toBeNull();
  });

  it.each([null, undefined, 'a string', 4, [], true])('drops %s, which is not one at all', (value) => {
    expect(readMark(value)).toBeNull();
  });

  it.each([
    ['tags', [5]],
    ['tags', 'postgres'],
    ['quote', { exact: 7 }],
    ['quote', 'words'],
    ['message', { role: 'nobody', index: 'x' }],
    ['message', 12],
    ['image', { src: 4 }],
    ['note', { body: 'x' }],
    ['order', 'first'],
    ['archivedAt', 'yesterday'],
    ['landing', 'found'],
  ])('lets go of a %s that is the wrong shape and keeps the highlight', (field, wrong) => {
    const read = readMark({ ...whole(), [field]: wrong }) as Record<string, unknown> | null;
    expect(read?.snapshot).toBe('Link mode is faster');
    expect(read && field in read).toBe(false);
  });

  it('gives a highlight what the library needs to draw it', () => {
    const read = readMark({ id: 'a', site: 'web', pageId: 'p', snapshot: 'words' }, 900)!;
    expect(read).toMatchObject({
      pageTitle: '',
      url: '',
      label: '',
      color: 'yellow',
      createdAt: 900,
      updatedAt: 900,
    });
    // The three places that used to stop the whole library drawing.
    expect(countTags([read])).toEqual([]);
    expect(siteLabel(read)).toBe('Unknown site');
    expect(linkToMark(read)).toBe('');
  });

  it('keeps a pen of your own, and draws an unreadable one in yellow', () => {
    expect(readMark({ ...whole(), color: '#14b8a6@45' })?.color).toBe('#14b8a6@45');
    expect(readMark({ ...whole(), color: 'url(x)' })?.color).toBe('yellow');
    // A name every object answers to is not a pen.
    const trick = readMark({ ...whole(), color: 'constructor' })!;
    expect(penOf(trick.color).name).toBe('Yellow');
  });

  it('never lets a site be a name every object answers to', () => {
    const trick = readMark({ ...whole(), site: 'constructor' })!;
    expect(typeof siteLabel(trick)).toBe('string');
  });

  it('gives an address that is not a page no link, and keeps the words', () => {
    const read = readMark({ ...whole(), url: 'javascript:alert(1)' })!;
    expect(linkToMark(read)).toBe('');
    expect(read.snapshot).toBe('Link mode is faster');
  });

  it('takes no time that is not one', () => {
    const read = readMark({ ...whole(), createdAt: 'x', updatedAt: 1e300 }, 5)!;
    expect(read.createdAt).toBe(5);
    expect(read.updatedAt).toBe(5);
  });

  it('does not carry a field nobody could have meant', () => {
    const file = JSON.parse(
      `{"id":"a","site":"web","pageId":"p","snapshot":"w","__proto__":{"polluted":true},"huge":"${'x'.repeat(
        50_000,
      )}"}`,
    );
    const read = readMark(file)! as unknown as Record<string, unknown>;
    expect(read.polluted).toBeUndefined();
    expect(Object.keys(read)).not.toContain('__proto__');
    expect(Object.keys(read)).not.toContain('huge');
  });

  it('reads a whole list, and one that is not a list as nothing', () => {
    expect(readMarks([whole(), null, { id: 'b' }]).map((mark) => mark.id)).toEqual(['m1']);
    expect(readMarks({ 0: whole() })).toEqual([]);
  });
});

describe('a backup with one bad entry in it', () => {
  it('reads the rest, and what is left of the bad one', () => {
    const file = JSON.stringify({
      app: 'kona',
      version: 2,
      exportedAt: 700,
      marks: [whole(), { ...whole(), id: 'm2', tags: [5] }, { ...whole(), id: 'm3', quote: { exact: 7 } }],
    });
    const { marks } = readBackup(file);
    expect(marks.map((mark) => mark.id)).toEqual(['m1', 'm2', 'm3']);
    expect(marks[0]).toEqual(whole());
    expect(() => countTags(marks)).not.toThrow();
    expect(() => marks.map(linkToMark)).not.toThrow();
  });
});
