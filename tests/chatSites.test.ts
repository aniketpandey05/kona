import { beforeEach, describe, expect, it } from 'vitest';
import { renderAppShell, renderChatPutAway, renderClaudeConversation, renderGeminiConversation, renderGeminiSections, TURNS } from './support/chatPages';
import { chatgptAdapter } from '../src/adapters/chatgpt';
import { claudeAdapter } from '../src/adapters/claude';
import { geminiAdapter } from '../src/adapters/gemini';
import type { SiteAdapter } from '../src/adapters/types';
import { buildTextIndex } from '../src/core/textIndex';

/**
 * Whether Kona can see a conversation, in every shape a site is known to
 * serve.
 *
 * These are hand-written pages (tests/support/chatPages.ts says so at length), so a
 * pass means *Kona reads the shape that was reported* and never *Kona works on
 * the site today*. What they do stop is the thing that happened in November
 * 2026: a new shape being added in one place and the old one lost in another.
 */
const at = (adapter: SiteAdapter, path: string, origin: string) =>
  adapter.getConversationId(new URL(path, origin));

const words = (adapter: SiteAdapter, i: number) =>
  buildTextIndex(adapter.getContentRoot(adapter.getMessages()[i]!)).text.trim();

beforeEach(() => {
  document.body.innerHTML = '<main id="thread"></main>';
  document.title = '';
});
const thread = () => document.getElementById('thread')!;

describe('ChatGPT, in the app shell it moved to in November 2026', () => {
  beforeEach(() => renderAppShell(thread(), 'c1'));

  it('finds every message, with its author and its own id', () => {
    const messages = chatgptAdapter.getMessages();
    expect(messages).toHaveLength(TURNS.length * 2);
    expect(messages.slice(0, 2).map((each) => [each.role, each.messageId])).toEqual([
      ['user', 'c1-u0'],
      ['assistant', 'c1-a0'],
    ]);
  });

  it('reads the words and not the label naming who said them', () => {
    expect(words(chatgptAdapter, 0)).toBe(TURNS[0]!.question);
    expect(words(chatgptAdapter, 1)).toMatch(/^Run the stack detached/);
  });

  // `fallback-turn-0` is where a message sits. Keeping that as its id would
  // land on whatever is first the next time the page holds fewer of them.
  it('says it has no id rather than passing off a position as one', () => {
    thread().innerHTML =
      '<div data-content-search-unit-key="fallback-turn-0:0:assistant"><div data-markdown-text-style="">hi</div></div>';
    expect(chatgptAdapter.getMessages()[0]!.messageId).toBeUndefined();
  });

  it('leaves out a chat you were reading earlier, kept in the page and hidden', () => {
    thread().insertAdjacentHTML('afterbegin', renderChatPutAway('earlier'));
    const ids = chatgptAdapter.getMessages().map((each) => each.messageId);
    expect(ids).toHaveLength(TURNS.length * 2);
    expect(ids.some((id) => id?.startsWith('earlier'))).toBe(false);
  });

  it('knows the newest reply is unfinished from the turn itself, in any language', () => {
    const turns = thread().querySelectorAll('[data-talvt-turn-state]');
    turns[turns.length - 1]!.setAttribute('data-talvt-turn-state', 'streaming');
    const messages = chatgptAdapter.getMessages();
    expect(chatgptAdapter.isStreaming(messages[messages.length - 1]!)).toBe(true);
    expect(chatgptAdapter.isStreaming(messages[1]!)).toBe(false);
  });
});

describe('ChatGPT addresses', () => {
  const id = (path: string) => at(chatgptAdapter, path, 'https://chatgpt.com');

  it('does not file every chat that has just begun as one chat', () => {
    expect(id('/c/WEB:aaa')).not.toBe(id('/c/WEB:bbb'));
  });

  it('expects messages in a chat and not on a settings page', () => {
    expect(chatgptAdapter.expectsMessages!(new URL('https://chatgpt.com/c/abc'))).toBe(true);
    expect(chatgptAdapter.expectsMessages!(new URL('https://chatgpt.com/gpts'))).toBe(false);
  });
});

describe('Claude', () => {
  const id = (path: string) => at(claudeAdapter, path, 'https://claude.ai');

  it('finds every message once, though a reply matches twice', () => {
    renderClaudeConversation(thread());
    const messages = claudeAdapter.getMessages();
    expect(messages).toHaveLength(TURNS.length * 2);
    expect(messages.slice(0, 2).map((each) => each.role)).toEqual(['user', 'assistant']);
    expect(words(claudeAdapter, 0)).toBe(TURNS[0]!.question);
    expect(words(claudeAdapter, 1)).toMatch(/^Run the stack detached/);
  });

  it('only calls the flagged reply unfinished', () => {
    renderClaudeConversation(thread());
    const replies = thread().querySelectorAll('[data-testid="assistant-message"]');
    replies[replies.length - 1]!.setAttribute('data-is-streaming', 'true');
    const messages = claudeAdapter.getMessages();
    expect(claudeAdapter.isStreaming(messages[messages.length - 1]!)).toBe(true);
    expect(claudeAdapter.isStreaming(messages[1]!)).toBe(false);
  });

  it('works on a shared conversation and a project, and not where a chat is about to begin', () => {
    expect(id('/chat/abc-1')).toBe('abc-1');
    expect(id('/share/xyz')).toBe('/share/xyz');
    expect(id('/project/p1')).toBe('/project/p1');
    expect(id('/new')).toBeNull();
    expect(id('/')).toBeNull();
  });
});

describe.each([
  ['the page most accounts still have', renderGeminiConversation],
  ['the rewrite being rolled out in December 2026', renderGeminiSections],
])('Gemini, on %s', (_name, draw) => {
  beforeEach(() => draw(thread()));

  it('finds every message and reads its words', () => {
    const messages = geminiAdapter.getMessages();
    expect(messages).toHaveLength(TURNS.length * 2);
    expect(messages.slice(0, 2).map((each) => each.role)).toEqual(['user', 'assistant']);
    expect(words(geminiAdapter, 0)).toBe(TURNS[0]!.question);
    expect(words(geminiAdapter, 1)).toMatch(/^Run the stack detached/);
  });

  it('calls nothing unfinished while nothing is being written', () => {
    expect(geminiAdapter.getMessages().some((each) => geminiAdapter.isStreaming(each))).toBe(false);
  });
});

describe('Gemini, the rest', () => {
  const id = (path: string) => at(geminiAdapter, path, 'https://gemini.google.com');

  it('takes the reply at its word about being finished', () => {
    renderGeminiSections(thread());
    const replies = thread().querySelectorAll('[data-test-id="model-response"]');
    replies[replies.length - 1]!.setAttribute('data-turn-status', 'streaming');
    const messages = geminiAdapter.getMessages();
    expect(geminiAdapter.isStreaming(messages[messages.length - 1]!)).toBe(true);
    expect(geminiAdapter.isStreaming(messages[1]!)).toBe(false);
  });

  it('works on a shared conversation, and not where a chat is about to begin', () => {
    expect(id('/app/abc')).toBe('abc');
    expect(id('/u/1/app/abc')).toBe('abc');
    expect(id('/gem/cook/abc')).toBe('abc');
    expect(id('/share/xyz')).toBe('/share/xyz');
    expect(id('/app')).toBeNull();
    expect(id('/u/1/app')).toBeNull();
    expect(id('/gem/cook')).toBeNull();
    expect(id('/')).toBeNull();
  });

  it('is named after the chat that is open, never after a heading in a reply', () => {
    document.title = 'Google Gemini';
    renderGeminiSections(thread());
    thread().querySelector('[data-model-response-turn-id]')!.insertAdjacentHTML('afterbegin', '<h1>Step one</h1>');
    expect(geminiAdapter.getConversationTitle()).toBe('Untitled chat');
    document.body.insertAdjacentHTML(
      'beforeend',
      '<nav><a aria-current="page"><span data-test-id="conversation-title">Docker questions</span></a></nav>',
    );
    expect(geminiAdapter.getConversationTitle()).toBe('Docker questions');
  });
});
