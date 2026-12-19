import type { Role } from '../core/types';
import type { MessageRef, SiteAdapter } from './types';

/**
 * ChatGPT rewrites its markup regularly, and a single hard-coded selector means
 * the extension dies silently when it does. So messages are looked for several
 * ways and the first that finds any wins. Add a new way at the top when the
 * markup moves again; leave the old ones, they cost nothing.
 */
interface Strategy {
  /** Elements that are whole messages, in document order. */
  find(): Element[];
  roleOf(el: Element): Role | null;
  idOf(el: Element): string | undefined;
}

const asRole = (value: string | null): Role | null =>
  value === 'user' || value === 'assistant' ? value : null;

/** `<turn>:<index>:<role>`, and the role at the end is the only place it is said. */
const roleOfUnit = (key: string | null): Role | null => asRole(key?.split(':').pop() ?? null);

/** The first id in a list of them, and never an empty one. */
const firstId = (value: string | null | undefined): string | undefined =>
  value?.trim().split(/[\s,]+/)[0] || undefined;

const STRATEGIES: Strategy[] = [
  // The app shell ChatGPT moved to in November 2026, which dropped every
  // attribute the three below it look for. Two projects that measured it on
  // signed-in pages agree on these names; Kona has not been able to.
  {
    find: () => [...document.querySelectorAll('[data-content-search-unit-key]')],
    roleOf: (el) => roleOfUnit(el.getAttribute('data-content-search-unit-key')),
    // The id sits inside a reply and around a question. The unit key itself is
    // never used for one: it can be `fallback-turn-0`, which is a position.
    idOf: (el) =>
      firstId(
        el
          .querySelector('[data-chatgpt-selection-message-id]')
          ?.getAttribute('data-chatgpt-selection-message-id'),
      ) ??
      firstId(el.querySelector('[data-response-body]')?.getAttribute('data-response-body')) ??
      firstId(
        el
          .closest('[data-chatgpt-search-message-ids]')
          ?.getAttribute('data-chatgpt-search-message-ids'),
      ),
  },
  // Long-standing: every message carries its author and id as data attributes.
  {
    find: () => [...document.querySelectorAll('[data-message-author-role]')],
    roleOf: (el) => asRole(el.getAttribute('data-message-author-role')),
    idOf: (el) => el.getAttribute('data-message-id') ?? undefined,
  },
  // Turn-based markup: an <article> per turn, carrying the author instead.
  {
    find: () => [...document.querySelectorAll('[data-turn]')],
    roleOf: (el) => asRole(el.getAttribute('data-turn')),
    idOf: (el) => el.getAttribute('data-turn-id') ?? undefined,
  },
  // Last resort: conversation turns, with the author dug out of a descendant
  // or inferred from the turn's position, since they always alternate.
  {
    find: () => [...document.querySelectorAll('[data-testid^="conversation-turn"]')],
    roleOf: (el) => {
      const inner = el.querySelector('[data-message-author-role]');
      const stated = asRole(inner?.getAttribute('data-message-author-role') ?? null);
      if (stated) return stated;
      const index = Number(/(\d+)\s*$/.exec(el.getAttribute('data-testid') ?? '')?.[1]);
      return Number.isFinite(index) ? (index % 2 === 0 ? 'user' : 'assistant') : null;
    },
    idOf: (el) =>
      el.querySelector('[data-message-id]')?.getAttribute('data-message-id') ?? undefined,
  },
  // Signed out, reportedly: a list item per message, carrying the author.
  {
    find: () => [...document.querySelectorAll('[data-message-role]')],
    roleOf: (el) => asRole(el.getAttribute('data-message-role')),
    idOf: (el) => el.getAttribute('data-message-id') ?? undefined,
  },
];

/** Where the words are. The new names first, then the ones they replaced. */
const CONTENT = [
  '[data-markdown-text-style]',
  '[data-user-message-bubble]',
  '.markdown, .whitespace-pre-wrap, [data-message-content], .prose',
];
const STOPPED = '[data-testid="stop-button"], button[aria-label*="stop" i]';
/** A turn that says of itself that it is still being written, in no language. */
const UNFINISHED = /stream|progress|pending|running|generat/i;
/**
 * A chat you were reading earlier, kept in the page beside the one you are
 * reading now and only hidden. Its messages are real ones from a different
 * conversation, so finding your words in there is landing in the wrong chat.
 */
const PUT_AWAY = '[hidden], [style*="display: none"], [style*="display:none"]';
/**
 * Matches /c/<id> and project chats like /g/g-p-<project>/c/<id>.
 *
 * Everything up to the next slash, because a chat that has just begun can be
 * called `WEB:<id>`, as other projects report it, and stopping at the colon
 * filed all of those as one chat.
 */
const CONVERSATION_PATH = /\/c\/([^/]+)/;
/** That stand-in, until the chat is given its own id. */
const PROVISIONAL = /^WEB:/;

export const chatgptAdapter: SiteAdapter = {
  site: 'chatgpt',

  getConversationId(url) {
    const known = url.pathname.match(CONVERSATION_PATH)?.[1];
    if (known) return known;
    // The path shape changed, or this is some other chat route. Key off the
    // path itself rather than giving up, which would hide the extension
    // completely; highlights still group per page and still come back.
    const path = url.pathname.replace(/\/+$/, '');
    return path && path !== '/' ? path : null;
  },

  isProvisional(pageId) {
    return PROVISIONAL.test(pageId);
  },

  getConversationTitle() {
    const title = document.title.replace(/\s*[-|]\s*ChatGPT$/i, '').trim();
    return title && title !== 'ChatGPT' ? title : 'Untitled chat';
  },

  expectsMessages(url) {
    return CONVERSATION_PATH.test(url.pathname) || url.pathname.startsWith('/share/');
  },

  getMessages() {
    for (const strategy of STRATEGIES) {
      const messages: MessageRef[] = [];
      for (const el of strategy.find()) {
        const role = strategy.roleOf(el);
        // System and tool messages aren't shown as chat bubbles.
        if (!role || el.closest(PUT_AWAY)) continue;
        messages.push({ el, role, messageId: strategy.idOf(el), index: messages.length });
      }
      if (messages.length) return messages;
    }
    return [];
  },

  getContentRoot(message) {
    // One at a time rather than as one list: a list gives back whichever comes
    // first in the page, and a reply quoting a question holds both.
    for (const selector of CONTENT) {
      const found = message.el.querySelector(selector);
      if (found) return found;
    }
    return message.el;
  },

  isStreaming(message) {
    // While a reply streams the composer shows a stop button, and only the
    // newest reply can be the one streaming.
    const turn = message.el.closest('[data-talvt-turn-state]');
    const unfinished = UNFINISHED.test(turn?.getAttribute('data-talvt-turn-state') ?? '');
    if (!unfinished && !document.querySelector(STOPPED)) return false;
    const replies = this.getMessages().filter((each) => each.role === 'assistant');
    return replies[replies.length - 1]?.el === message.el;
  },
};
