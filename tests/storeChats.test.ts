import { beforeEach, describe, expect, it } from 'vitest';
import { storage } from '#imports';
import { importMarks, loadAllMarks, loadMarks, mergeDuplicatePages, syncStore } from '../src/core/store';
import type { Mark } from '../src/core/types';

/**
 * A highlight kept in a chat while Kona took the chat for an ordinary page
 * (refiled in src/adapters). Wherever it comes in from, it goes where the
 * chat looks for it, and it is only ever kept in one place.
 */
const CHAT = 'https://chatgpt.com/c/abc-1';

const mark = (id: string, more: Partial<Mark> = {}): Mark => ({
  id,
  site: 'web',
  pageId: CHAT,
  pageTitle: 'A chat',
  url: CHAT,
  label: '',
  color: 'yellow',
  snapshot: `words of ${id}`,
  quote: { exact: `words of ${id}`, prefix: '', suffix: '', start: 0 },
  createdAt: 100,
  updatedAt: 100,
  ...more,
});

const asChat = (each: Mark): Mark => ({ ...each, site: 'chatgpt', pageId: 'abc-1' });

/** Every key a highlight is kept under, by id. */
async function homes(): Promise<Record<string, string[]>> {
  const found: Record<string, string[]> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (!key.startsWith('marks:')) continue;
    for (const each of JSON.parse(localStorage.getItem(key)!) as Mark[]) {
      (found[each.id] ??= []).push(key);
    }
  }
  return found;
}

beforeEach(() => localStorage.clear());

describe('a chat highlight filed as a web page, read in from a backup', () => {
  it('goes under the chat', async () => {
    expect(await importMarks([mark('a')])).toEqual({ added: 1, updated: 0 });
    expect((await loadMarks('chatgpt', 'abc-1')).map((each) => each.id)).toEqual(['a']);
    expect(await homes()).toEqual({ a: ['marks:chatgpt:abc-1'] });
  });

  it('replaces the copy already under the chat rather than sitting beside it', async () => {
    await storage.setItem('local:marks:chatgpt:abc-1', [asChat(mark('a'))]);
    await importMarks([mark('a', { updatedAt: 200, note: 'later' })]);
    expect(await homes()).toEqual({ a: ['marks:chatgpt:abc-1'] });
    expect((await loadMarks('chatgpt', 'abc-1'))[0]!.note).toBe('later');
  });

  it('leaves one copy where an older Kona had left two', async () => {
    await storage.setItem(`local:marks:web:${CHAT}`, [mark('a')]);
    await storage.setItem('local:marks:chatgpt:abc-1', [asChat(mark('a')), asChat(mark('b'))]);
    await syncStore.saveMarks!([mark('a', { updatedAt: 300 })]);
    expect(await homes()).toEqual({ a: ['marks:chatgpt:abc-1'], b: ['marks:chatgpt:abc-1'] });
    expect((await loadAllMarks()).filter((each) => each.id === 'a')).toHaveLength(1);
  });
});

describe('putting the library in order', () => {
  it('moves them under the chat, and keeps the newer copy where there were two', async () => {
    await storage.setItem(`local:marks:web:${CHAT}`, [mark('a', { updatedAt: 300, note: 'newer' }), mark('b')]);
    await storage.setItem('local:marks:chatgpt:abc-1', [asChat(mark('a'))]);
    await mergeDuplicatePages();
    expect(await homes()).toEqual({ a: ['marks:chatgpt:abc-1'], b: ['marks:chatgpt:abc-1'] });
    expect((await loadMarks('chatgpt', 'abc-1')).find((each) => each.id === 'a')!.note).toBe('newer');
  });
});
