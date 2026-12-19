import type { Mark } from './types';

/** Which highlight a newly opened or re-focused tab should jump to. */
export interface PendingJump {
  markId: string;
  pageId: string;
}

export type RuntimeMessage =
  /** Sent by the library: open the page this highlight belongs to and jump to it. */
  | { type: 'open-mark'; mark: Mark }
  /** Sent by a content script when it loads: is there a highlight waiting to be jumped to? */
  | { type: 'take-pending-jump' }
  /** Sent to a tab before starting Kona in it: is it there already? */
  | { type: 'are-you-there' }
  /** Sent to a tab that is already open. */
  | ({ type: 'jump-to-mark' } & PendingJump)
  /** Sent by the popup after the user allowed (or removed) a site. */
  | { type: 'sites-changed'; startOnTabId?: number }
  /** Sent by the popup: which sites has the user switched on? */
  | { type: 'list-sites' }
  /** Sent when the right-click menu item is used, so the selection becomes a highlight. */
  | { type: 'highlight-selection' }
  /** Right-click on a picture: keep it, with the bytes copied from the page (18). */
  | { type: 'highlight-image'; src: string }
  /**
   * The background kept the words of a selection this page could not place.
   * The page is told so it can say so: nothing is going to be painted.
   */
  | { type: 'kept-words-only' }
  /** Opens the library, optionally narrowed to one site's label. */
  | { type: 'open-library'; site?: string }
  /** Opens one space, straight from the panel that just filed something into it. */
  | { type: 'open-space'; spaceId: string };
