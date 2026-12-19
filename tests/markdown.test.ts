import { describe, expect, it } from 'vitest';
import { linkToMark } from '../src/core/link';
import { toMarkdown } from '../src/core/markdown';
import type { Mark } from '../src/core/types';

const mark = (partial: Partial<Mark>) =>
  ({
    site: 'chatgpt',
    pageId: 'c1',
    pageTitle: 'Docker setup help',
    url: 'https://chatgpt.com/c/c1',
    snapshot: 'docker compose up -d',
    createdAt: 1,
    ...partial,
  }) as Mark;

describe('toMarkdown', () => {
  it('groups highlights under their chat, with a link back', () => {
    const file = toMarkdown([mark({ id: 'a' })], new Date('2026-10-02T00:00:00Z'));
    expect(file).toContain('Exported 2026-10-02');
    expect(file).toContain('## Docker setup help');
    expect(file).toContain('ChatGPT, [open](https://chatgpt.com/c/c1)');
    expect(file).toContain('> docker compose up -d');
  });

  it('includes notes and tags', () => {
    const file = toMarkdown([mark({ id: 'a', note: 'keeps it running', tags: ['hpc', 'to read'] })]);
    expect(file).toContain('keeps it running');
    expect(file).toContain('#hpc #to-read');
  });

  it('keeps the user’s order within a chat and puts newer chats first', () => {
    const file = toMarkdown([
      mark({ id: 'a', snapshot: 'second', order: 1 }),
      mark({ id: 'b', snapshot: 'first', order: 0 }),
      mark({ id: 'c', pageId: 'c2', pageTitle: 'Newer chat', snapshot: 'newest', createdAt: 9 }),
    ]);
    expect(file.indexOf('## Newer chat')).toBeLessThan(file.indexOf('## Docker setup help'));
    expect(file.indexOf('> first')).toBeLessThan(file.indexOf('> second'));
  });

  it('quotes every line of a multi-line highlight', () => {
    expect(toMarkdown([mark({ id: 'a', snapshot: 'one\ntwo' })])).toContain('> one\n> two');
  });
});

describe('toMarkdown, a link for each passage (R46)', () => {
  const page = 'https://reading.test/a';
  const kept = (id: string, exact: string, partial: Partial<Mark> = {}) =>
    mark({
      id,
      site: 'web',
      pageId: page,
      pageTitle: 'A paper',
      url: page,
      snapshot: exact,
      quote: { exact, prefix: '', suffix: '', start: 0 },
      ...partial,
    });

  it('puts under every quote a link that lands on its own words', () => {
    const file = toMarkdown([
      kept('a', 'The tides follow the moon and not the wind.', { order: 0 }),
      kept('b', 'Salt marshes hold more carbon than forests do.', { order: 1 }),
    ]);
    const links = [...file.matchAll(/\[open at the passage\]\((.+)\)/g)].map((m) => m[1]!);
    expect(links).toHaveLength(2);
    expect(links[0]).toBe(linkToMark(kept('a', 'The tides follow the moon and not the wind.')));
    expect(links[0]).toContain('#:~:text=The%20tides%20follow');
    expect(links[1]).toContain('#:~:text=Salt%20marshes');
    // Each link sits under its own quote, before the next one begins.
    expect(file.indexOf(links[0]!)).toBeGreaterThan(file.indexOf('> The tides'));
    expect(file.indexOf(links[0]!)).toBeLessThan(file.indexOf('> Salt marshes'));
  });

  it('keeps the link whole in Markdown when the words have brackets in them', () => {
    const file = toMarkdown([kept('a', 'auth-param = token BWS ( token / quoted-string')]);
    const line = file.split('\n').find((each) => each.startsWith('[open at the passage]'))!;
    // An unbalanced bracket would end the link early in every Markdown reader.
    expect(line).toMatch(/^\[open at the passage\]\([^()\s]+\)$/);
  });

  it('gives a picture the page link it can have, and says nothing it cannot keep', () => {
    const picture = mark({
      id: 'p',
      site: 'web',
      url: page,
      snapshot: 'Coffee',
      image: { src: 'https://reading.test/a.jpg' } as Mark['image'],
    });
    const file = toMarkdown([picture]);
    // *Coffee* alone would land on the first coffee in the article, so there is no passage link.
    expect(file).not.toContain('open at the');
    expect(file).toContain(`[open](${page})`);
  });

  it('links a picture to the words near it when there are enough of them', () => {
    const picture = mark({
      id: 'p',
      site: 'web',
      url: page,
      snapshot: 'A heron standing in the reeds at dawn',
      image: { src: 'https://reading.test/a.jpg' } as Mark['image'],
    });
    expect(toMarkdown([picture])).toMatch(/\[open near the picture\]\(https:\/\/reading\.test\/a#:~:text=A%20heron/);
  });

  it('never writes a link a reader could not follow safely', () => {
    const file = toMarkdown([kept('a', 'Some words worth keeping here.', { url: 'javascript:alert(1)' })]);
    expect(file).not.toContain('javascript:');
  });
});
