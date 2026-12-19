import { describe, expect, it } from 'vitest';
import { pageAt, refiled } from '../src/adapters';
import type { Mark } from '../src/core/types';

const mark = (url: string, more: Partial<Mark> = {}): Mark => ({
  id: 'm1',
  site: 'web',
  pageId: url,
  pageTitle: 'A chat',
  url,
  label: '',
  color: 'yellow',
  snapshot: 'hello',
  quote: { exact: 'hello', prefix: '', suffix: '', start: 0 },
  createdAt: 1,
  updatedAt: 1,
  ...more,
});

describe('a chat highlight that was filed as a web page', () => {
  it.each([
    ['https://chatgpt.com/c/abc-1', 'chatgpt', 'abc-1'],
    ['https://claude.ai/chat/abc-1', 'claude', 'abc-1'],
    ['https://gemini.google.com/app/abc1', 'gemini', 'abc1'],
  ])('goes back where the chat looks for it: %s', (url, site, pageId) => {
    const moved = refiled(mark(url, { landing: 'lost' }));
    expect(moved).toMatchObject({ site, pageId, conversationId: pageId, id: 'm1', snapshot: 'hello' });
    expect(moved.landing).toBeUndefined();
  });

  it('stays lost where there was never anything to look for', () => {
    const moved = refiled(mark('https://chatgpt.com/c/abc-1', { landing: 'lost', quote: undefined }));
    expect(moved.landing).toBe('lost');
  });

  it('leaves everything else exactly as it is', () => {
    const page = mark('https://example.com/post');
    expect(refiled(page)).toBe(page);
    const start = mark('https://chatgpt.com/');
    expect(refiled(start)).toBe(start);
    const chat = { ...mark('https://chatgpt.com/c/abc-1'), site: 'chatgpt' as const };
    expect(refiled(chat)).toBe(chat);
  });
});

describe('which page an address is', () => {
  it('asks the adapter that knows the host', () => {
    expect(pageAt('https://chatgpt.com/c/abc-1')).toEqual({ site: 'chatgpt', pageId: 'abc-1' });
    expect(pageAt('https://example.com/a?utm_source=x')).toEqual({
      site: 'web',
      pageId: 'https://example.com/a',
    });
  });
  it('says nothing about what is not an address', () => {
    expect(pageAt('nope')).toBeNull();
  });
});
