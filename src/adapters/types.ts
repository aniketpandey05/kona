import type { Role, SiteId } from '../core/types';

export interface MessageRef {
  el: Element;
  role: Role;
  messageId?: string;
  /** Position among all messages currently in the page. */
  index: number;
}

/**
 * Everything site-specific lives behind this interface. When a site changes
 * its markup, only its adapter should need fixing.
 */
export interface SiteAdapter {
  site: SiteId;
  /** What one conversation is, in the user's words. Chat sites have chats. */
  conversationNoun?: 'chat' | 'page';
  getConversationId(url: URL): string | null;
  getConversationTitle(): string;
  /**
   * Whether this address is one that ought to have messages on it.
   *
   * It is what separates *the site changed its layout and Kona is blind* from
   * *this is the settings page*. Both look like no messages from in here, and
   * only the first is worth telling anybody about. Left out where there are no
   * messages to miss, which is every ordinary page.
   */
  expectsMessages?(url: URL): boolean;
  /**
   * Whether a conversation id is only a stand-in until the site gives the
   * chat its own address. What is kept under one moves to the real one.
   */
  isProvisional?(pageId: string): boolean;
  getMessages(): MessageRef[];
  /** The element holding the message text, without action bars or labels. */
  getContentRoot(message: MessageRef): Element;
  isStreaming(message: MessageRef): boolean;
}
