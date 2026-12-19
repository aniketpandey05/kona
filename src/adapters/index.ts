import { scriptForHost } from '../core/sites';
import type { Mark, SiteId } from '../core/types';
import { chatgptAdapter } from './chatgpt';
import { claudeAdapter } from './claude';
import { geminiAdapter } from './gemini';
import type { SiteAdapter } from './types';
import { webAdapter } from './web';

const ADAPTERS: Record<SiteId, SiteAdapter> = {
  chatgpt: chatgptAdapter,
  claude: claudeAdapter,
  gemini: geminiAdapter,
  web: webAdapter,
};

/** Which site an address belongs to, and what Kona files that page under. */
export function pageAt(address: string): { site: SiteId; pageId: string } | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const known = scriptForHost(url.hostname) as SiteId;
  const adapter = ADAPTERS[known] ?? webAdapter;
  const pageId = adapter.getConversationId(url);
  return pageId ? { site: adapter.site, pageId } : null;
}

/**
 * A highlight from a chat that was filed as an ordinary web page, put back
 * where the chat will look for it.
 *
 * Until 1.8 the script started on the tab in front of you when you allowed a
 * site was always the ordinary-page one. So the first things anybody kept in
 * ChatGPT, Claude or Gemini were filed under the address rather than the
 * conversation, and after one reload the script that knows the chat looked
 * somewhere else and found nothing. They were in the library the whole time
 * and never on the page again.
 *
 * Anything that is not one of those comes back untouched, the same object.
 */
export function refiled(mark: Mark): Mark {
  if (mark.site !== 'web') return mark;
  const page = pageAt(mark.url);
  if (!page || page.site === 'web') return mark;
  const { landing, ...rest } = mark;
  return {
    ...rest,
    site: page.site,
    pageId: page.pageId,
    conversationId: page.pageId,
    // It was looked for by the wrong script, so *lost* was never really found
    // out. A passage with no quote cannot be looked for at all, and stays so.
    ...(landing && !mark.quote ? { landing } : {}),
  };
}
