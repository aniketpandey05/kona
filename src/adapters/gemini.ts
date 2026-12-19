import type { MessageRef, SiteAdapter } from './types';

/**
 * gemini.google.com, in both of the shapes it has at the moment.
 *
 * The one it has had for years builds its chat from custom elements. Since
 * December 2026 Google has been moving accounts, in stages, to a rewrite that
 * uses plain sections with a `data-test-id`, so two people looking at the same
 * address can be looking at different pages and one person can be moved
 * overnight. Both are looked for, always. Nothing here is a translated label.
 */
const USER = 'user-query, section[data-test-id="user-query"]';
const ASSISTANT = 'model-response, section[data-test-id="model-response"]';
const USER_CONTENT = '.query-text, [data-testid="user-prompt-content"]';
/** It names the turn as well as holding its words, so it is where the id is. */
const TURN_ID = 'data-model-response-turn-id';
const ASSISTANT_CONTENT = `message-content, [${TURN_ID}]`;
// Gemini shows a stop control while a reply is being written.
const STREAMING = '.stop-icon, [data-test-id="stop-button"], .blinking-cursor';
/** The rewrite says it on the reply itself, which is better than guessing. */
const TURN_STATUS = 'data-turn-status';
const WRITING = new Set(['pending', 'streaming']);
/** The chat you are in, named in the list down the side. */
const OPEN_CHAT =
  'a[aria-current="page"] .title-text, a[aria-current="page"] [data-test-id="conversation-title"]';
// Matches /app/<id> and chats inside a Gem, /gem/<gem>/<id>.
const CONVERSATION_PATH = /\/(?:app|gem\/[\w-]+)\/([\w-]+)/;
/** Where a chat is about to begin, with or without an account number in front. */
const NOT_YET = /^(?:\/u\/\d+)?(?:\/(?:app|gem\/[\w-]+))?$/;

export const geminiAdapter: SiteAdapter = {
  site: 'gemini',

  getConversationId(url) {
    const known = url.pathname.match(CONVERSATION_PATH)?.[1];
    if (known) return known;
    // A shared conversation, mostly. Its path is a better name than none,
    // which would hide Kona on it altogether.
    const path = url.pathname.replace(/\/+$/, '');
    return NOT_YET.test(path) ? null : path;
  },

  expectsMessages(url) {
    return CONVERSATION_PATH.test(url.pathname) || url.pathname.startsWith('/share/');
  },

  getConversationTitle() {
    const open = document.querySelector(OPEN_CHAT)?.textContent?.trim();
    if (open) return open;
    // A reply can have headings of its own, and the first of those is not
    // what the chat is called.
    const heading = [...document.querySelectorAll('h1:not([class*="hidden"])')]
      .find((each) => !each.closest(ASSISTANT))
      ?.textContent?.trim();
    if (heading) return heading;
    const title = document.title.replace(/(?:\s*[-|]\s*|^)(?:Google )?Gemini$/i, '').trim();
    return title || 'Untitled chat';
  },

  getMessages() {
    const messages: MessageRef[] = [];
    for (const el of document.querySelectorAll(`${USER}, ${ASSISTANT}`)) {
      const role = el.matches(USER) ? 'user' : 'assistant';
      const messageId =
        role === 'assistant'
          ? el.querySelector(`[${TURN_ID}]`)?.getAttribute(TURN_ID) || undefined
          : undefined;
      messages.push({ el, role, messageId, index: messages.length });
    }
    return messages;
  },

  getContentRoot(message) {
    const content = message.el.querySelector(
      message.role === 'user' ? USER_CONTENT : ASSISTANT_CONTENT,
    );
    return content ?? message.el;
  },

  isStreaming(message) {
    const status = message.el.getAttribute(TURN_STATUS);
    if (status) return WRITING.has(status);
    if (!document.querySelector(STREAMING)) return false;
    const replies = document.querySelectorAll(ASSISTANT);
    return replies[replies.length - 1] === message.el;
  },
};
