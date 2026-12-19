import { browser, storage, type ContentScriptContext } from '#imports';
import type { MessageRef, SiteAdapter } from '../adapters/types';
import {
  fileIntoActiveSpace,
  keepOutOfActiveSpace,
  loadActiveSpace,
  setActiveSpaceId,
  watchActiveSpaceId,
} from '../core/activeSpace';
import { blockAt, rangeOverBlocks } from '../core/block';
import { debounce } from '../core/debounce';
import { describeLanding, readableText } from '../core/fragment';
import { describeMessage, resolveMarks, type Resolution, type ResolvedMark } from '../core/locate';
import type { PendingJump, RuntimeMessage } from '../core/messages';
import { moveItem, nextOrder, sortByOrder } from '../core/order';
import { HighlightPainter } from '../core/painter';
import { loadPaused, watchPaused } from '../core/pause';
import { describeQuote } from '../core/quote';
import { collapseSpace } from '../core/text';
import { linkToMark } from '../core/link';
import { siteLabel } from '../core/sites';
import type { Space } from '../core/spaces';
import {
  loadAllMarks,
  loadMarks,
  removeMark,
  restoreMark,
  saveOrder,
  syncStore,
  upsertMark,
  watchMarks,
  watchSpaces,
} from '../core/store';
import { loadTheme, watchTheme, type Theme } from '../core/theme';
import { buildTextIndex, spanFromRange, type TextIndex, type TextSpan } from '../core/textIndex';
import { DEFAULT_PENS, type PenId } from '../core/pens';
import { KEPT_AS, KEPT_QUALITY, imageKey, scaleTo, UNDESCRIBED, wordsFor } from '../core/image';
import {
  loadLastPen,
  loadPalette,
  penToUse,
  rememberLastPen,
  watchLastPen,
  watchPalette,
} from '../core/palette';
import type { Mark } from '../core/types';
import { canSeeWords, firstBox, scrollToWords, unfold } from './landing';

/**
 * Tag name of the shadow-root host that holds all of our UI, different on
 * every load.
 *
 * Closed is not enough on its own (3i). Kona starts after the page's own
 * scripts, so a page that knew the name could define it first, and the
 * constructor the browser then runs for Kona's element is the page's: it
 * calls attachInternals and is handed the closed root. A name it cannot know
 * in advance leaves it nothing to define in time, and defining one after the
 * element is there gets no root, because that is decided when the root is
 * made.
 */
export const UI_TAG = `kona-ui-${randomHex(8)}`;

/**
 * Random hex from `crypto.getRandomValues`, which every page has.
 * `crypto.randomUUID` exists only on https pages, and on http ones nothing
 * could be kept at all.
 */
function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** A new highlight's id, shaped like the UUIDs Kona has always used. */
export function newMarkId(): string {
  const hex = randomHex(16).split('');
  hex[12] = '4';
  hex[16] = '89ab'[parseInt(hex[16]!, 16) & 3]!;
  const all = hex.join('');
  return `${all.slice(0, 8)}-${all.slice(8, 12)}-${all.slice(12, 16)}-${all.slice(16, 20)}-${all.slice(20)}`;
}

// A chat page that still shows no messages after this long probably has a changed layout.
const BROKEN_AFTER_MS = 5000;
// When to look again after arriving somewhere, while the page settles.
const SETTLING_MS = [150, 500, 1000, 2000];
const NOTICE_MS = 4000;
const JUMP_FLASH_MS = 1600;
// When to look again at whether a landing arrived. Twice, because a picture
// further up that finishes loading moves everything below it.
const JUMP_CHECKS_MS = [700, 1600];
// How long to keep looking for a highlight the library asked us to jump to.
const JUMP_WAIT_MS = 15000;
const JUMP_POLL_MS = 300;
// How long a page has to have held still before it counts as having arrived.
const QUIET_MS = 1200;
// Scrolling through a chat that keeps only part of itself on the page. Every
// screen waits until the page has held still for a moment, up to a limit, and
// the two ends wait longer, because that is where a site asks its server.
const SEARCH_MS = { chat: 45_000, page: 8_000 };
const SEARCH_SETTLED_MS = 120;
const SEARCH_STEP_MS = 600;
const SEARCH_END_MS = 2500;
// Looking for a passage whose words have changed means reading the whole page
// for something close, and a page that keeps changing would have Kona doing it
// all day for a passage that has gone. So: this long at a time, counted from
// the first such look and never less than one look, then a rest that grows
// with what the whole pass cost, and then, for one already looked for, never
// more than one part in twenty of the time, and only once the page has changed.
const LOOK_SLICE_MS = 40;
const LOOK_PAUSE_MS = 100;
const LOOK_REST = 2;
const LOOK_AGAIN_MS = 2000;
const LOOK_SHARE = 20;
// When to decide that a page really does not hold a passage any more.
const LOST_AFTER_MS = 12_000;
// How long a selection has to stop changing before a finger is taken to have
// finished dragging it about.
const SELECTION_SETTLE_MS = 250;
const UNDO_MS = 7000;
const MARK_HASH = '#bookmark=';
// Approximate note card size, used to keep it on screen. Matches .k-card in styles.css.
const CARD_WIDTH = 300;
const CARD_HEIGHT = 200;
const CARD_GAP = 8;
// Clicks on these keep their normal behaviour instead of opening a highlight's note.
const INTERACTIVE = 'a, button, input, textarea, select, [contenteditable="true"]';

export interface PanelItem {
  mark: Mark;
  found: boolean;
  /** Asked for, looked for all through the chat, and not there. */
  sought?: boolean;
}

export interface NoteCardState {
  markId: string;
  /** Viewport position next to the highlight; null docks the card beside the panel. */
  position: { top: number; left: number } | null;
  focusNote: boolean;
  /** Opened from the keyboard, so the keyboard should go to it. */
  takeFocus?: boolean;
}

/**
 * What is left of a tapped highlight once you have selected something.
 *
 * Two bars were being drawn at once, on top of each other. Tapping a highlight
 * opens its bar (10c); selecting text opens the selection bar; and nothing
 * closed the first when the second arrived, so selecting a passage you had
 * already highlighted, or clicking one and then dragging a selection, put a
 * `Delete / pen / Note` bar and a `four pens / Note` bar in the same place,
 * 2px apart, both at the maximum z-index. Measured on a triple-click: 257px
 * of bar from x=335 and 185px from x=496, overlapping for 96 of them, with
 * the word *Note* on screen twice.
 *
 * The selection is the newer intention, so it wins and the bar closes.
 *
 * The note pad is left where it is, which in practice it never needs, since
 * any mousedown outside it saves what was typed and closes it (Note.tsx)
 * before a selection can be captured at all. It is here so that this is not
 * the code that drops a draft if a selection ever arrives by some other
 * route: a pad is something somebody is in the middle of writing, and a bar
 * is not.
 */
export function cardAfterSelecting(card: NoteCardState | null): NoteCardState | null {
  return card?.focusNote ? card : null;
}

/**
 * The space new highlights are going into, as the panel needs to say it.
 *
 * 2e: the panel always says where highlights are going, in words, whenever a
 * space is active. A quiet mode that silently changes where your work goes is
 * a bad trade for a saved click: you set a space on Monday, forget, and
 * spend Thursday filing amoeba research into it.
 */
export interface ActiveSpaceState {
  id: string;
  name: string;
  /**
   * How many people are in it. More than one means a passage filed here is
   * visible to other people, which is a different act from keeping it in your
   * own library, and the panel never lets the two look alike (25).
   */
  people: number;
  /** The passages already gathered here, from every page (2f). */
  items: Mark[];
}

export interface ViewState {
  /**
   * Whether Kona is running here at all.
   *
   * Since 3e there is no soft switch: a content script only exists on a site
   * the browser has granted, so by the time this object does, the answer is
   * yes. It is kept because the panel still has to draw nothing before a page
   * is recognised, and because taking the permission back tears the script
   * down rather than setting this to false.
   */
  enabled: boolean;
  pageId: string | null;
  /** Highlights in the user's order. */
  items: PanelItem[];
  /** A just-deleted highlight that can still be brought back. */
  undo: { label: string } | null;
  /** Viewport position of the current text selection, when it can be highlighted. */
  selection: { top: number; bottom: number; left: number; streaming: boolean } | null;
  card: NoteCardState | null;
  health: 'ok' | 'no-messages';
  /** The page has had long enough to arrive that not finding something means something. */
  settled: boolean;
  /**
   * The pen marked with last, which is what the bar's Note button uses. Null
   * until something has been marked on this device.
   */
  lastPen: PenId | null;
  /** The pens in the case, which you can add to (12). */
  pens: PenId[];
  /** Where highlights are going, and what is already there. Null when none is set. */
  activeSpace: ActiveSpaceState | null;
  /**
   * What the thing you are reading is called here. Kona started on AI chats
   * and now runs on anything, so the panel has to stop calling a blog post a
   * chat, the adapter already knows which it is.
   */
  noun: 'chat' | 'page';
  dark: boolean;
  notice: string | null;
  /**
   * Where to draw an outline, for every kept picture on this page (18).
   *
   * An image is not text, so the CSS Custom Highlight API cannot paint it.
   * These are viewport rectangles recomputed on every refresh, and the outline
   * is drawn in Kona's own layer from them, never in the page's DOM, which is
   * the same discipline everything else here keeps.
   */
  outlines: Outline[];
}

export interface Outline {
  markId: string;
  color: PenId;
  top: number;
  left: number;
  width: number;
  height: number;
}

interface PendingSelection {
  message: MessageRef;
  index: TextIndex;
  span: TextSpan;
  range: Range;
  /** A reply still being written, at either end of it. */
  streaming: boolean;
}

/**
 * The page itself, standing in for a message.
 *
 * A report beside a chat, an artifact, a shared conversation, two replies
 * dragged across in one go: all of them are words on the page in front of you,
 * and selecting any of them used to do nothing and say nothing, or keep the
 * first reply and quietly drop the rest. They are filed with the conversation
 * like anything else from it, and looked for on the page as a whole.
 *
 * It is also what is left on the day a site changes how it is built and no
 * message can be told from another. Kona says so, and goes on working.
 */
function wholePage(): MessageRef {
  return { el: document.body, role: 'assistant', index: OUTSIDE };
}

/** The place in a conversation of something that is not in one of its messages. */
const OUTSIDE = -1;

/** Not the box you type in, and not the list of your other chats. */
function canBeMarked(range: Range): boolean {
  const at = range.commonAncestorContainer;
  const el = at instanceof Element ? at : at.parentElement;
  return !!el && document.body.contains(el) && !el.closest('nav, [contenteditable="true"], textarea');
}

/** Where the bar goes: by the words, wherever they are on the screen now. */
function placeFor(range: Range) {
  const { top, bottom, left, width } = range.getBoundingClientRect();
  return { top, bottom, left: left + width / 2 };
}

export class KonaController {
  private state: ViewState = {
    enabled: true,
    lastPen: null,
    pageId: null,
    noun: 'chat',
    items: [],
    undo: null,
    selection: null,
    card: null,
    health: 'ok',
    settled: false,
    pens: [...DEFAULT_PENS],
    activeSpace: null,
    dark: false,
    notice: null,
    outlines: [],
  };
  /** Every highlight from every site, loaded when the search box opens. */
  private allMarks: Mark[] = [];

  /** The space being worked in, or null. Watched, because it is set elsewhere. */
  private activeSpace: Space | null = null;
  private unwatchActive: (() => void) | undefined;
  private unwatchSpaces: (() => void) | undefined;
  private unwatchPens: (() => void) | undefined;
  private unwatchPaused: (() => void) | undefined;
  private unwatchLastPen: (() => void) | undefined;
  /** Kept for a few seconds after a delete, so it can be undone. */
  private deleted: Mark | null = null;
  /**
   * A deleted picture's bytes, held for as long as the undo is offered.
   *
   * Taken out of storage with the highlight so a deleted picture stops taking
   * room immediately, and kept here rather than thrown away, because bringing
   * a highlight back and finding the picture gone would be a worse kind of
   * undo than none at all.
   */
  private deletedImage: string | null = null;
  /** The element the page scrolls in, found again on every refresh. */
  private readonly listeners = new Set<() => void>();
  private readonly painter = new HighlightPainter();
  private marks: Mark[] = [];
  private resolved = new Map<string, ResolvedMark>();
  /** The picture each image highlight is currently sitting on (18). */
  private readonly images = new Map<string, HTMLImageElement>();
  private pending: PendingSelection | null = null;
  /**
   * 26a: the paragraph the current run of Alt-clicks started from, so the next
   * one can grow the run rather than replace it. It lives exactly as long as
   * the bar does, because `clearSelectionDraft` forgets it, which makes the
   * rule the one already on screen: while the bar is up another Alt-click
   * grows the run, and once it is down the next one starts again.
   */
  private tookFrom: Element | null = null;
  private unwatch: (() => void) | undefined;
  private openedAt = 0;
  /** The address as it was last looked at. See `followAddress`. */
  private address = '';
  /** When the page last changed under us. */
  private changedAt = 0;
  /** Every highlight found at any moment since this page was opened. */
  private readonly seen = new Set<string>();
  /** The ones somebody asked for that a search of the whole chat did not find. */
  private readonly sought = new Set<string>();
  /** What a passage that has been edited says now, so it is looked for once. */
  private readonly remembered = new Map<string, string>();
  /** When a highlight whose words have changed may be looked for again. */
  private readonly lookAgainAt = new Map<string, number>();
  /** The ones nobody has had the time to look for properly, not even once. */
  private unlooked = new Set<string>();
  /** When each was last looked for properly, to compare with `changedAt`. */
  private readonly lookedAt = new Map<string, number>();
  /** The messages seen while the address was a provisional one. */
  private readonly provisionalMessages = new Set<string>();
  /** No looking for edited passages before this, after a pass that did. */
  private restUntil = 0;
  private nextLook: number | undefined;
  /** Goes up each time somebody scrolls, types or presses for themselves. */
  private hands = 0;
  private theme: Theme = 'system';
  /** Where "next highlight" continues from; -1 means nowhere yet. */
  private cursor = -1;
  // Streaming replies mutate the page constantly, so also refresh at least once a second.
  private readonly scheduleRefresh = debounce(
    () => {
      this.followAddress();
      this.refresh();
    },
    200,
    1000,
  );
  /** True only while a mouse button is down, which a finger never does. */
  private mouseDown = false;
  private readonly captureWhenSettled = debounce(() => {
    if (!this.mouseDown) this.captureSelection();
  }, SELECTION_SETTLE_MS);

  constructor(
    private readonly ctx: ContentScriptContext,
    private readonly adapter: SiteAdapter,
  ) {
    this.state = { ...this.state, noun: adapter.conversationNoun ?? 'chat' };
  }

  getState = (): ViewState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async start(): Promise<void> {
    const observer = new MutationObserver(() => {
      this.changedAt = Date.now();
      this.scheduleRefresh();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    this.ctx.onInvalidated(() => {
      observer.disconnect();
      this.scheduleRefresh.cancel();
      this.captureWhenSettled.cancel();
      this.unwatch?.();
      this.unwatchActive?.();
      this.unwatchSpaces?.();
      this.unwatchPens?.();
      this.unwatchPaused?.();
      this.unwatchLastPen?.();
      this.painter.dispose();
    });

    // Where highlights are going. Watched on both sides: the id changes when a
    // space is picked here or in another tab, and the space's own contents
    // change whenever anything is filed into it anywhere.
    void loadPalette().then((pens) => this.setState({ pens }));
    this.unwatchPens = watchPalette((pens) => this.setState({ pens }));

    // Which pen was last used, so Note offers that one rather than whichever
    // happens to sit first in the case. Watched as well as read: the bar in
    // another tab of the same site should not go on offering a stale colour.
    void loadLastPen().then((lastPen) => this.setState({ lastPen }));
    this.unwatchLastPen = watchLastPen((lastPen) => this.setState({ lastPen }));

    // Off, if it was left off. Read once at start and then watched, because
    // the switch is in the popup, which is a different page: the tab you are
    // reading has to hear about it without being reloaded, and every open tab
    // has to go quiet at once rather than one at a time as you visit them.
    void loadPaused().then((paused) => this.setEnabled(!paused));
    this.unwatchPaused = watchPaused((paused) => this.setEnabled(!paused));

    void this.syncActiveSpace();
    this.unwatchActive = watchActiveSpaceId(() => void this.syncActiveSpace());
    this.unwatchSpaces = watchSpaces(() => void this.syncActiveSpace());

    // Told about an address before anybody has gone there, and about ones
    // nobody ever goes to: a download, an email link, a click the site undid.
    // Believing it wiped the paint off a page you were still on, and filed the
    // next thing you kept under the download. So it only says *look*.
    this.ctx.addEventListener(window, 'wxt:locationchange', () => {
      this.ctx.setTimeout(this.followAddress, 0);
    });
    const { navigation } = window as { navigation?: EventTarget };
    navigation?.addEventListener('currententrychange', this.followAddress);
    this.ctx.onInvalidated(() =>
      navigation?.removeEventListener('currententrychange', this.followAddress),
    );
    // Somebody taking over. A search scrolling through a chat stops when they do.
    for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const) {
      this.ctx.addEventListener(
        window,
        type,
        (event) => {
          if (event.isTrusted) this.hands++;
        },
        { capture: true, passive: true },
      );
    }
    // The selection is only final after mouseup has been handled.
    this.ctx.addEventListener(document, 'mouseup', () => this.ctx.setTimeout(this.captureSelection, 0));
    // A finger sends no mouseup worth waiting for. On a phone the selection is
    // dragged about by handles Safari draws itself, and all the page hears is
    // selectionchange, so a selection that has stopped changing counts as a
    // finished one too. A mouse still waits for its button to come up, so
    // nothing opens mid-drag where there is one.
    this.ctx.addEventListener(document, 'selectionchange', this.captureWhenSettled);
    this.ctx.addEventListener(document, 'pointerdown', this.onPointerDown, { capture: true });
    this.ctx.addEventListener(document, 'pointerup', this.onPointerUp, { capture: true });
    this.ctx.addEventListener(document, 'pointercancel', this.onPointerUp, { capture: true });
    this.ctx.addEventListener(document, 'click', this.onClick);
    this.ctx.addEventListener(document, 'keyup', this.onKeyUp);
    // Toolbar and card positions are viewport rects, which go stale when anything scrolls.
    this.ctx.addEventListener(document, 'scroll', this.onViewportChange, { capture: true });
    this.ctx.addEventListener(window, 'resize', this.onViewportChange);
    // The library asks an already-open tab to jump to a highlight.
    const answer = (message: unknown): Promise<{ handled: boolean }> | undefined => {
      const request = message as RuntimeMessage;
      if (request.type === 'are-you-there') return Promise.resolve({ handled: true });
      if (request.type === 'jump-to-mark') {
        void this.jumpWhenReady(request.markId, request.pageId);
        // Heard, so nobody needs to start a second Kona to do it.
        return Promise.resolve({ handled: true });
      }
      if (request.type === 'highlight-image') void this.highlightImage(request.src);
      if (request.type === 'highlight-selection') {
        // Answered with whether it was kept, not with having been asked. The
        // right-click menu also fires on pages Kona cannot run in, and over
        // words in a frame that this page cannot see into, and there the
        // background keeps the selection itself (16). Saying *handled* to
        // everything is how those came to do nothing at all.
        return this.highlightSelection().then((handled) => ({ handled }));
      }
      if (request.type === 'kept-words-only') {
        this.notify('Kept in your library. Kona cannot paint or find it in this part of the page.');
      }
      return undefined;
    };
    // Through `sendResponse`, not by handing the promise back: only recent
    // Chromes wait for one. An older Chrome would hear nothing, take the
    // selection for one this page could not keep, and file it a second time.
    const onMessage = (
      message: unknown,
      _sender: unknown,
      sendResponse: (response: { handled: boolean }) => void,
    ) => {
      const answering = answer(message);
      if (!answering) return undefined;
      answering.then(sendResponse, () => sendResponse({ handled: false }));
      return true as const;
    };
    browser.runtime.onMessage.addListener(onMessage);
    // Taken off with the rest. Allowing a site can start Kona in a tab where
    // it is already running, and the copy that was shut down went on hearing
    // the right-click menu: it kept the words and cleared the selection, the
    // live one then found nothing selected, and the background kept a second,
    // words-only copy that could never be found.
    this.ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));

    this.theme = await loadTheme();
    watchTheme((theme) => {
      this.theme = theme;
      this.refresh();
    });

    this.address = location.href;
    await this.openConversation(new URL(location.href));
    void this.followRequestedJump();
  }

  /**
   * Right-click → Highlight. The selection is still live when the menu fires, so
   * this is the same path as the toolbar, minus the toolbar. It is the way in on
   * sites whose own selection popup sits on top of ours.
   *
   * Says whether anything came of it. While Kona is switched off it keeps the
   * words all the same, because somebody asked it to: filed under their page
   * like any other, and painted once it is on again. Only saying no would have
   * the background keep a copy that can never be found.
   */
  async highlightSelection(): Promise<boolean> {
    this.readSelection();
    if (!this.pending) return false;
    if (this.pending.streaming) {
      this.notify('Wait for the reply to finish, then highlight it.');
      return true;
    }
    // The first pen in the case, not a hardcoded yellow: somebody whose first
    // pen is teal has said which pen they reach for (12).
    await this.highlight(this.state.pens[0] ?? 'yellow');
    return true;
  }

  async highlight(color: PenId, { withNote = false } = {}): Promise<void> {
    const pending = this.pending;
    const pageId = this.state.pageId;
    if (!pending || !pageId || pending.streaming) return;

    const { range, index } = pending;
    const quote = describeQuote(index.text, pending.span);
    // What a browser will be able to find, for the link, worked out while the
    // words are still in front of us (fragment.ts).
    // A chat can replace a reply while the bar is up, and then there is no page
    // left to ask. The words were read before that, and they are kept.
    const there = index.root.isConnected && range.startContainer.isConnected;
    const landing = there ? describeLanding(range, index.root) : undefined;
    const now = Date.now();
    const mark: Mark = {
      id: newMarkId(),
      site: this.adapter.site,
      pageId,
      pageTitle: this.adapter.getConversationTitle(),
      url: location.href,
      message: describeMessage(pending.message, index.text),
      quote: landing ? { ...quote, landing } : quote,
      label: '',
      color,
      order: nextOrder(this.marks),
      // The copy kept of the passage, not the thing the matcher uses: `quote`
      // above stays verbatim. This is what the library shows and what a
      // Markdown export writes, so it carries no page indentation, and a row
      // of a table does not run its cells together.
      snapshot: (there && readableText(range, index.root)) || collapseSpace(quote.exact),
      createdAt: now,
      updatedAt: now,
    };

    window.getSelection()?.removeAllRanges();
    this.clearSelectionDraft();
    this.marks = [...this.marks, mark];
    this.refresh();
    // So the next Note comes out in the colour you have been using.
    void rememberLastPen(color);
    if (withNote) this.openCard(mark.id, true);
    await upsertMark(mark);

    // While a space is active a new highlight goes into it as well as into the
    // library, with nothing to file by hand (DEFINITIONS, Active space).
    if (this.activeSpace) {
      await fileIntoActiveSpace(mark.id);
      await this.syncActiveSpace();
      // 2e and 2g together: the thing that says where it went is the same
      // thing that takes it back out, so marking opens the bar. Only while a
      // space is active: with none set there is nothing to confirm, and a
      // page you are reading stays quiet.
      if (!withNote && this.state.enabled) this.openCard(mark.id, false);
    }
  }

  /**
   * 2f: picking which space is active is a small control in the panel, not a
   * list of spaces. A picker, not a fifth screen.
   */
  async setActiveSpace(id: string | null): Promise<void> {
    await setActiveSpaceId(id);
    await this.syncActiveSpace();
  }

  /**
   * A passage in the active space, clicked. Clicking it in a space does
   * exactly what clicking it in the library does: it lands you on the exact
   * words (DEFINITIONS, Space). When those words are on this page that is a
   * jump. When they are on one of the other four articles the background opens
   * it and Kona does the landing at the other end, and only where nobody can
   * be asked is it the link, which leaves the landing to the browser.
   */
  openMark(mark: Mark): void {
    if (this.marks.some((each) => each.id === mark.id)) {
      this.jump(mark.id);
      return;
    }
    void browser.runtime
      .sendMessage({ type: 'open-mark', mark } satisfies RuntimeMessage)
      .catch(() => null)
      .then((answer) => {
        if ((answer as { opened?: boolean } | null)?.opened) return;
        window.open(linkToMark(mark), '_blank', 'noopener');
      });
  }

  /** 2g: keep this one in the library only, after all. */
  async keepOutOfSpace(markId: string): Promise<void> {
    await keepOutOfActiveSpace(markId);
    await this.syncActiveSpace();
  }

  /**
   * Reload where highlights are going and what is already there.
   *
   * Every mark in the library is read, not just this page's: a space gathers
   * across pages, which is the whole reason it exists. That only happens while
   * a space is active, so a page with none set pays nothing for it.
   */
  private async syncActiveSpace(): Promise<void> {
    const space = await loadActiveSpace();
    this.activeSpace = space;
    if (!space) {
      this.setState({ activeSpace: null });
      return;
    }
    this.allMarks = await loadAllMarks();
    const byId = new Map(this.allMarks.map((mark) => [mark.id, mark]));
    this.setState({
      activeSpace: {
        id: space.id,
        name: space.name,
        people: space.people?.length ?? 0,
        // A space can point at a highlight that has since been deleted; the
        // library is the only place a highlight actually lives.
        items: space.markIds
          .map((id) => byId.get(id))
          .filter((mark): mark is Mark => mark !== undefined),
      },
    });
  }

  async updateMark(id: string, patch: Partial<Pick<Mark, 'color' | 'note' | 'tags'>>): Promise<void> {
    const mark = this.marks.find((m) => m.id === id);
    if (!mark) return;
    const updated: Mark = { ...mark, ...patch, updatedAt: Date.now() };
    this.marks = this.marks.map((m) => (m.id === id ? updated : m));
    this.refresh();
    await upsertMark(updated);
  }

  async saveNote(id: string, note: string): Promise<void> {
    if (this.state.card?.markId === id) this.closeCard();
    const trimmed = note.trim();
    const mark = this.marks.find((m) => m.id === id);
    if (!mark || (mark.note ?? '') === trimmed) return;
    await this.updateMark(id, { note: trimmed || undefined });
  }

  /** Moves a highlight to a new position in the user's list. */
  async move(id: string, toIndex: number): Promise<void> {
    const pageId = this.state.pageId;
    const ordered = sortByOrder(this.marks);
    const from = ordered.findIndex((m) => m.id === id);
    if (!pageId || from === -1 || from === toIndex) return;

    this.marks = moveItem(ordered, from, toIndex).map((m, order) =>
      m.order === order ? m : { ...m, order },
    );
    this.refresh();
    await saveOrder(this.adapter.site, pageId, this.marks.map((m) => m.id));
  }

  async remove(id: string): Promise<void> {
    const pageId = this.state.pageId;
    const mark = this.marks.find((m) => m.id === id);
    if (!pageId || !mark) return;
    if (this.state.card?.markId === id) this.closeCard();
    this.painter.clearFlash();

    this.deleted = mark;
    if (mark.image?.kept) {
      this.deletedImage = await storage.getItem<string>(imageKey(id));
      await storage.removeItem(imageKey(id));
    }
    this.marks = this.marks.filter((m) => m.id !== id);
    this.refresh();
    this.setState({ undo: { label: mark.label || mark.snapshot } });
    this.ctx.setTimeout(() => {
      if (this.deleted?.id === id) {
        this.deleted = null;
        this.deletedImage = null;
        this.setState({ undo: null });
      }
    }, UNDO_MS);

    await removeMark(this.adapter.site, pageId, id);
  }

  /** Brings back the highlight deleted a moment ago. */
  undoDelete(): void {
    const mark = this.deleted;
    if (!mark) return;
    const picture = this.deletedImage;
    this.deleted = null;
    this.deletedImage = null;
    this.marks = [...this.marks, mark];
    this.setState({ undo: null });
    this.refresh();
    // Not an ordinary save. Deleting it was written down, so that a folder
    // would not hand it back, and putting it back has to take that away too or
    // the next sync deletes it all over again. The copy held here takes the
    // time it was saved with, or the next thing written from it, such as
    // being found lost, would put the old time back.
    void restoreMark(mark, picture).then((saved) => {
      this.marks = this.marks.map((each) => (each.id === saved.id ? saved : each));
    });
  }

  /** Goes to a highlight. `thenOpen` also opens its bar, for a keyboard. */
  jump(id: string, { thenOpen = false } = {}): void {
    const index = this.state.items.findIndex((item) => item.mark.id === id);
    if (index !== -1) this.cursor = index;
    void this.jumpToMark(id).then((arrived) => {
      if (arrived && thenOpen) this.openCard(id, false, true);
    });
  }

  /** Moves to the next (+1) or previous (-1) highlight in the user's order. */
  step(delta: number): void {
    const { items } = this.state;
    if (items.length === 0) return;
    const from = this.cursor === -1 ? (delta > 0 ? -1 : items.length) : this.cursor;
    const next = clamp(from + delta, 0, items.length - 1);
    this.cursor = next;
    this.notify(`${next + 1} of ${items.length}`);
    void this.jumpToMark(items[next]!.mark.id);
  }

  /** Lands on the words. Says whether it did. */
  private async jumpToMark(id: string): Promise<boolean> {
    this.refresh(id);
    const hit = this.whereIs(id) ?? (await this.searchFor(id));
    if (typeof hit === 'string') {
      const { noun } = this.state;
      if (hit === 'absent') {
        this.notify(
          noun === 'chat'
            ? 'Kona looked through this chat and could not find these words. They are still in your library.'
            : 'These words are not on this page any more. They are still in your library.',
        );
      } else if (hit === 'unfinished') {
        // Not the same thing as not there, and saying it was is what told
        // people a chat had changed when it had only been slow.
        this.notify(`Kona could not look through all of this ${noun}. These words are still in your library.`);
      }
      return false;
    }
    this.sought.delete(id);
    this.arriveAt(id, hit);
    // There, and nowhere on the screen: a tab of the page that is not showing,
    // or a section folded away by something other than `<details>`. Opening it
    // is the page's own business, so this says which of the two things is true.
    if (!firstBox(hit)) {
      this.notify(`These words are in a part of this ${this.state.noun} that is folded away. Open it to see them.`);
    }
    return true;
  }

  /** Where a highlight is on the page right now, a picture as much as a passage. */
  private whereIs(id: string): Range | undefined {
    const range = this.resolved.get(id)?.range;
    const picture = this.images.get(id);
    if (range || !picture) return range;
    const around = document.createRange();
    around.selectNode(picture);
    return around;
  }

  private arriveAt(id: string, range: Range): void {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    unfold(range);
    scrollToWords(range, smooth ? 'smooth' : 'instant');
    if (this.resolved.has(id)) this.painter.flashRange(range, JUMP_FLASH_MS);
    this.previewing = false;

    // Looked at again, and from where the words are *now*: smooth scrolling can
    // stall while a page is not painting, a page still loading moves, and one
    // that redraws itself has thrown away the range this started with. Not once
    // somebody has started scrolling, because then they are the one going
    // somewhere.
    const hands = this.hands;
    for (const wait of JUMP_CHECKS_MS) {
      this.ctx.setTimeout(() => {
        const now = this.whereIs(id);
        if (this.hands !== hands || !now || canSeeWords(now)) return;
        scrollToWords(now, 'instant');
        if (this.resolved.has(id)) this.painter.flashRange(now, JUMP_FLASH_MS);
      }, wait);
    }
  }

  /**
   * Goes looking for a highlight the page does not have on it.
   *
   * A long chat keeps only the part you are near, and some of them drop what
   * is below you as readily as what is above. So this goes up to the beginning
   * a screen at a time, and then down to the end, and reads each screen once
   * the site has finished drawing it.
   *
   * It lasts as long as it takes, up to a limit, rather than a fixed number of
   * screens: twelve was not enough to reach the top of the chats people keep
   * things from. It stops the moment somebody scrolls for themselves, which is
   * *you stopped me* and not *it is not here*. Running out of time, or passing
   * a reply whose words had not been drawn, is *not everywhere yet*, and only
   * a search that saw all of it says *absent*.
   */
  private async searchFor(id: string): Promise<Search> {
    const scroller = this.findScroller();
    const { noun, pageId } = this.state;
    const giveUpAt = Date.now() + SEARCH_MS[noun];
    const hands = this.hands;
    const stopped = () =>
      this.ctx.isInvalid || this.hands !== hands || this.state.pageId !== pageId;
    const notice = `Looking through this ${noun}…`;
    let complete = true;

    if (scroller) {
      // Put back by what was on the screen rather than by a distance from the
      // top: going up loads older messages above you, and the same distance
      // is then somewhere near the beginning.
      const backToWhereYouWere = this.placeIn(scroller);
      // At once, whatever the page's own stylesheet says about scrolling: one
      // that glides has not moved yet when it is asked whether it could.
      const goTo = (top: number) => scroller.scrollTo({ top, behavior: 'instant' });
      this.setState({ notice });
      let ended = false;
      for (const direction of [-1, 1]) {
        if (direction === 1) backToWhereYouWere();
        ended = false;
        while (Date.now() < giveUpAt) {
          const before = { top: scroller.scrollTop, height: scroller.scrollHeight };
          goTo(before.top + direction * scroller.clientHeight * 0.9);
          const atTheEnd = Math.abs(scroller.scrollTop - before.top) < 2;
          const asking = atTheEnd && noun === 'chat';
          await this.drawn(asking ? SEARCH_END_MS : SEARCH_STEP_MS, () =>
            atTheEnd ? scroller.scrollHeight !== before.height : true,
          );
          // A reply on the screen with nothing in it yet is one whose words
          // are on their way, so it is waited for, and remembered if they
          // never come.
          if (this.blankOnScreen(scroller)) {
            await this.drawn(SEARCH_END_MS, () => !this.blankOnScreen(scroller));
            if (this.blankOnScreen(scroller)) complete = false;
          }
          if (stopped()) {
            this.setState({ notice: null });
            return 'stopped';
          }
          this.refresh(id);
          const hit = this.whereIs(id);
          if (hit) {
            this.setState({ notice: null });
            return hit;
          }
          if (atTheEnd && scroller.scrollHeight === before.height) {
            ended = true;
            break;
          }
        }
        if (!ended) complete = false;
      }
      backToWhereYouWere();
      if (this.state.notice === notice) this.setState({ notice: null });
    }

    if (!complete) {
      this.refresh();
      return 'unfinished';
    }
    this.sought.add(id);
    this.refresh();
    return 'absent';
  }

  /**
   * How to get back to what was on the screen: the first message in view and
   * how far down it sat, or failing that the distance from the bottom.
   */
  private placeIn(scroller: HTMLElement): () => void {
    const top = viewTopOf(scroller);
    const first = this.adapter.getMessages().find((each) => each.el.getBoundingClientRect().bottom > top);
    const offset = first ? first.el.getBoundingClientRect().top - top : 0;
    const fromBottom = scroller.scrollHeight - scroller.scrollTop;
    return () => {
      const again =
        first &&
        (first.el.isConnected
          ? first.el
          : first.messageId
            ? this.adapter.getMessages().find((each) => each.messageId === first.messageId)?.el
            : undefined);
      const to = again
        ? scroller.scrollTop + again.getBoundingClientRect().top - viewTopOf(scroller) - offset
        : scroller.scrollHeight - fromBottom;
      scroller.scrollTo({ top: to, behavior: 'instant' });
    };
  }

  /** Whether a message in view has no words in it yet. */
  private blankOnScreen(scroller: HTMLElement): boolean {
    if (this.state.noun !== 'chat') return false;
    const top = viewTopOf(scroller);
    const bottom = top + (scroller === document.scrollingElement ? innerHeight : scroller.clientHeight);
    return this.adapter.getMessages().some((each) => {
      const box = each.el.getBoundingClientRect();
      if (box.bottom <= top || box.top >= bottom) return false;
      return !this.adapter.getContentRoot(each).textContent?.trim();
    });
  }

  /** Waits until the page has stopped changing, or for as long as is reasonable. */
  private async drawn(limit: number, happened: () => boolean): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < limit && !this.ctx.isInvalid) {
      await delay(this.ctx, 40);
      const still = Date.now() - Math.max(this.changedAt, startedAt) >= SEARCH_SETTLED_MS;
      if (still && happened()) return;
    }
  }

  /** The element the chat actually scrolls in, which is rarely the window. */
  private findScroller(): HTMLElement | null {
    const first = this.adapter.getMessages()[0]?.el;
    for (let el = first?.parentElement ?? null; el; el = el.parentElement) {
      const overflow = getComputedStyle(el).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight + 10) {
        return el as HTMLElement;
      }
    }
    const page = document.scrollingElement as HTMLElement | null;
    return page && page.scrollHeight > page.clientHeight + 10 ? page : null;
  }

  /** Lights up a highlight in the chat while its panel entry is hovered; null turns it off. */
  private previewing = false;
  preview(id: string | null): void {
    const range = id ? this.resolved.get(id)?.range : undefined;
    if (range) this.painter.flashRange(range);
    // Only what this lit. Going to a highlight moves the keyboard off its row,
    // which says so here, and that put out the light on the words just landed
    // on.
    else if (this.previewing) this.painter.clearFlash();
    this.previewing = !!range;
  }

  /** Opens a highlight's note from the panel, scrolling to the highlight when it's on the page. */
  editNote(id: string): void {
    this.refresh();
    if (this.resolved.has(id)) this.jump(id);
    this.openCard(id, true);
  }

  /** Opens the library page listing highlights from every site. */
  openLibrary(site?: string): void {
    void browser.runtime
      .sendMessage({ type: 'open-library', site } satisfies RuntimeMessage)
      .catch(() => undefined);
  }

  /** Opens one space, for the panel's "added to…" line. */
  openSpace(spaceId: string): void {
    void browser.runtime
      .sendMessage({ type: 'open-space', spaceId } satisfies RuntimeMessage)
      .catch(() => {
        // The page may be closing; nothing to do.
      });
  }

  /** The same library, already narrowed to the site being read. */
  openSiteLibrary(): void {
    this.openLibrary(siteLabel({ site: this.adapter.site, url: location.href }));
  }

  openCard(markId: string, focusNote = false, takeFocus = false): void {
    this.setState({ card: { markId, position: this.cardPosition(markId), focusNote, takeFocus } });
  }

  closeCard(): void {
    if (this.state.card) this.setState({ card: null });
  }

  /**
   * What Escape does, wherever it was pressed.
   *
   * Innermost first, and one press per thing, so it always closes whatever is
   * nearest rather than everything at once. The panel answers it last, in
   * `Panel.tsx`, once neither of these is up.
   */
  dismiss(): void {
    // Selecting text is not a request to highlight it, and most of the time
    // the answer to an unwanted bar is this rather than switching Kona off.
    // The selection itself is left alone: Escape dismisses Kona's offer, not
    // the words you were holding, and nothing brings the bar back until you
    // select something else.
    if (this.state.selection) this.clearSelectionDraft();
    else this.closeCard();
  }

  /** Jumps to a highlight opened from the library, or from a link ending in #bookmark=<id>. */
  private async followRequestedJump(): Promise<void> {
    const fromLink = location.hash.startsWith(MARK_HASH)
      ? decodeURIComponent(location.hash.slice(MARK_HASH.length))
      : null;
    if (fromLink && this.state.pageId) {
      history.replaceState(null, '', location.pathname + location.search);
      await this.jumpWhenReady(fromLink, this.state.pageId);
      return;
    }
    const pending = (await browser.runtime
      .sendMessage({ type: 'take-pending-jump' } satisfies RuntimeMessage)
      .catch(() => null)) as PendingJump | null;
    if (pending) await this.jumpWhenReady(pending.markId, pending.pageId);
  }

  /**
   * Waits for the words, not only for the highlight, then goes to them.
   *
   * The highlight comes out of this browser's storage and is there at once.
   * The words come from the site, and every chat fetches them after the page
   * has loaded. Going as soon as the first had arrived meant saying *could not
   * find this one* a second before it was painted on the screen.
   *
   * So it waits until they can be seen, and only goes looking for them once
   * the page has drawn something and then held still.
   */
  private async jumpWhenReady(markId: string, pageId: string): Promise<void> {
    const deadline = Date.now() + JUMP_WAIT_MS;
    const hands = this.hands;
    while (Date.now() < deadline && !this.ctx.isInvalid) {
      if (this.state.pageId === pageId && this.marks.some((m) => m.id === markId)) {
        this.refresh();
        const arrived =
          document.readyState === 'complete' &&
          this.adapter.getMessages().length > 0 &&
          Date.now() - Math.max(this.changedAt, this.openedAt) > QUIET_MS;
        if (this.whereIs(markId) || arrived) break;
      }
      await delay(this.ctx, JUMP_POLL_MS);
    }
    if (this.state.pageId !== pageId) return;
    if (!this.marks.some((m) => m.id === markId)) {
      this.notify('That highlight is not kept in this browser any more.');
      return;
    }
    // Somebody who has started reading while the words were on their way is
    // not dragged back to them, nor through the whole chat looking for them.
    if (this.hands !== hands) {
      if (this.whereIs(markId)) {
        this.notify(`The words you opened this ${this.state.noun} for are here now. Open Kona to go to them.`);
      }
      return;
    }
    this.jump(markId);
  }

  /**
   * Where the page is now, if it has moved.
   *
   * Asked of the address bar and not of whoever raised it: an event can name
   * somewhere nobody went. Cheap enough to ask whenever the page changes as
   * well, which is what catches a move that nothing announced.
   */
  private followAddress = (): void => {
    if (location.href === this.address) return;
    this.address = location.href;
    void this.openConversation(new URL(location.href));
  };

  private async openConversation(url: URL): Promise<void> {
    const pageId = this.adapter.getConversationId(url);
    if (pageId === this.state.pageId) return;
    const carried = this.carriedTo(pageId);

    this.unwatch?.();
    this.unwatch = undefined;
    this.marks = [];
    this.pending = null;
    this.tookFrom = null;
    this.cursor = -1;
    this.seen.clear();
    this.sought.clear();
    this.remembered.clear();
    this.lookAgainAt.clear();
    this.lookedAt.clear();
    this.unlooked.clear();
    this.provisionalMessages.clear();
    this.restUntil = 0;
    this.openedAt = Date.now();
    this.painter.clearFlash();
    this.setState({
      pageId,
      items: [],
      selection: null,
      card: null,
      health: 'ok',
      settled: false,
    });
    if (!pageId) {
      this.refresh();
      return;
    }

    this.unwatch = watchMarks(this.adapter.site, pageId, (marks) => {
      this.marks = marks;
      this.refresh();
    });
    if (carried.length > 0) {
      // Through the same door as a backup, which takes each one out of where
      // it was as it puts it here, so none is left under both.
      const now = Date.now();
      await syncStore.saveMarks?.(
        carried.map((mark) => ({ ...mark, pageId, url: url.href, updatedAt: Math.max(now, mark.updatedAt + 1) })),
      );
    }
    const marks = await loadMarks(this.adapter.site, pageId);
    if (this.state.pageId !== pageId) return;
    this.marks = marks;
    this.refresh();
    const opened = this.openedAt;
    const stillHere = () => this.state.pageId === pageId && this.openedAt === opened;
    // Looked at again while the page settles. A site can keep the chat you
    // move to in the page already and only show it, a change of style that
    // nothing here is watching for, so it would otherwise wait for the next
    // change of words.
    for (const wait of SETTLING_MS) {
      this.ctx.setTimeout(() => {
        if (stillHere()) this.refresh();
      }, wait);
    }
    // Re-check once the page has had time to render, so a broken layout gets reported.
    this.ctx.setTimeout(() => this.refresh(), BROKEN_AFTER_MS + 100);
    // For this visit only: one that left and came back has had no time yet.
    this.ctx.setTimeout(() => {
      if (stillHere()) void this.recordLandings({ lost: true });
    }, LOST_AFTER_MS);
  }

  /**
   * Highlights kept while a chat had only a provisional address, and are now
   * on the real one.
   *
   * A new chat can be at `WEB:<id>` until the site gives it its own, and
   * what was kept in between was filed under an address nobody can open
   * again: gone from the chat the moment the real one arrived. They move with
   * it, but only where the messages they were kept from are still the ones
   * on the page, which is what says it is the same chat.
   */
  private carriedTo(pageId: string | null): Mark[] {
    const was = this.state.pageId;
    const provisional = this.adapter.isProvisional;
    if (!was || !pageId || !provisional?.(was) || provisional(pageId) || this.marks.length === 0) return [];
    const onPage = this.adapter.getMessages().map((each) => each.messageId);
    return onPage.some((id) => id && this.provisionalMessages.has(id)) ? this.marks : [];
  }

  /**
   * Writing down which highlights this page can no longer land on (13).
   *
   * The in-page notice is live and needs nothing stored. The library's half
   * does: *marks it in the library, so you can see what has rotted rather
   * than meeting it one at a time*, and the library never visits the page.
   *
   * Everything here is about not being wrong. A highlight goes unresolved for
   * plenty of innocent reasons, and writing "this is gone" on one of those is
   * the main ability degrading quietly, which is worse than not saying it at
   * all. So this is deliberately narrow:
   *
   * - **Ordinary web pages only.** The chat sites render their older messages
   *   when you scroll to them, so a passage merely further up the thread looks
   *   exactly like one that has been edited away.
   * - **Only once the page has had its chance**, well after it opened, and
   *   only for one that was never found at any moment since. A page that draws
   *   what you scroll to has the words for a while and then does not.
   * - **Only on the same part of the same page.** An app that keeps its place
   *   after a `#` is one address with many pages behind it, and a passage from
   *   one of them is not missing from the others.
   * - **It clears itself.** A page that was rewritten can be rewritten back,
   *   and a highlight found again is not rotted. So every pass that finds one
   *   takes the mark off.
   */
  private async recordLandings({ lost = false } = {}): Promise<void> {
    if (this.adapter.site !== 'web' || !this.state.enabled) return;
    const ready =
      lost &&
      document.readyState === 'complete' &&
      // A tab nobody has looked at yet may not have drawn its words at all.
      document.visibilityState === 'visible' &&
      this.adapter.getMessages().length > 0;

    const changed: Mark[] = [];
    for (const mark of this.marks) {
      const found = this.resolved.has(mark.id) || this.images.has(mark.id);
      const gone =
        ready &&
        !this.seen.has(mark.id) &&
        !this.unlooked.has(mark.id) &&
        sameRoute(mark.url, location.href);
      if (gone && mark.landing !== 'lost') changed.push({ ...mark, landing: 'lost' });
      if (found && mark.landing === 'lost') {
        const { landing: _gone, ...rest } = mark;
        changed.push(rest as Mark);
      }
    }
    if (changed.length === 0) return;

    // `updatedAt` is left alone on purpose. Nobody edited anything, and a
    // library sorted by when you last touched something should not reshuffle
    // because a page you were reading had been rewritten.
    const byId = new Map(changed.map((mark) => [mark.id, mark]));
    this.marks = this.marks.map((mark) => byId.get(mark.id) ?? mark);
    for (const mark of changed) await upsertMark(mark);
  }

  /**
   * Keeping a picture (18).
   *
   * Right-click, keep. The menu hands over the picture's address and this
   * finds the element it belongs to, which is what makes the rest possible:
   * the bytes are already decoded in the page, the words near it are readable,
   * and where it sits is known.
   *
   * Everything about it is a highlight. It goes in the library, it takes a
   * pen, it can carry a note, it files into the active space. What differs is
   * underneath: no quote selector, an outline instead of paint, and a weaker
   * way back.
   */
  async highlightImage(src: string): Promise<void> {
    const pageId = this.state.pageId;
    if (!pageId) return;
    const pictures = [...document.images];
    const found =
      pictures.find((img) => img.currentSrc === src || img.src === src) ??
      pictures.find((img) => img.currentSrc.startsWith(src) || src.startsWith(img.currentSrc));
    if (!found) return;

    const now = Date.now();
    const id = newMarkId();
    const kept = await keepACopy(found, id);
    const words = wordsFor({
      alt: found.alt,
      caption: found.closest('figure')?.querySelector('figcaption')?.textContent,
      title: found.title,
      nearby: nearestWords(found),
    });

    const mark: Mark = {
      id,
      site: this.adapter.site,
      pageId,
      pageTitle: this.adapter.getConversationTitle(),
      url: location.href,
      label: '',
      color: this.state.pens[0] ?? 'yellow',
      order: nextOrder(this.marks),
      snapshot: words || UNDESCRIBED,
      image: {
        src: found.currentSrc || found.src,
        index: pictures.indexOf(found),
        width: found.naturalWidth || found.width,
        height: found.naturalHeight || found.height,
        kept,
      },
      createdAt: now,
      updatedAt: now,
    };

    this.marks = [...this.marks, mark];
    this.refresh();
    await upsertMark(mark);
    const space = await fileIntoActiveSpace(mark.id);
    if (space) this.notify(`Kept in ${space.name}`);
    else if (!kept) {
      // Said once, where it happened. The highlight is real either way, and
      // somebody who keeps a chart expects the chart (18).
      this.notify('Kept. That site would not let Kona copy the picture itself.');
    }
  }

  /**
   * Where each kept picture is on the page right now.
   *
   * By source first and by its place among the page's pictures second, which
   * is the weaker half of the anchor and the reason a picture is likelier than
   * a passage to end up in 13's state. Nothing is written into the page: the
   * outline is drawn in Kona's own layer, from these rectangles.
   */
  private resolveImages(): Outline[] {
    this.images.clear();
    // Nearly every page. This runs each time one changes, and on the ones with
    // a thousand pictures going through them all was work for no answer.
    if (!this.marks.some((mark) => mark.image)) return [];
    const pictures = [...document.images];
    const outlines: Outline[] = [];
    for (const mark of this.marks) {
      const anchor = mark.image;
      if (!anchor) continue;
      const found =
        pictures.find((img) => img.currentSrc === anchor.src || img.src === anchor.src) ??
        pictures[anchor.index];
      if (!found || !found.isConnected) continue;
      this.images.set(mark.id, found);
      const box = found.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      outlines.push({
        markId: mark.id,
        color: mark.color,
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height,
      });
    }
    return outlines;
  }

  /** Looks at the page again. `sought` is worth any amount of time: somebody asked for it. */
  private refresh(sought?: string): void {
    const { pageId, card, enabled } = this.state;
    if (!enabled) {
      // Switched off here: stop painting and show nothing, but keep everything saved.
      this.resolved.clear();
      this.painter.paint([]);
      this.painter.clearFlash();
      this.setState({ items: [], card: null, selection: null });
      return;
    }
    const messages = pageId ? this.adapter.getMessages() : [];
    if (pageId && this.adapter.isProvisional?.(pageId)) {
      for (const { messageId } of messages) if (messageId) this.provisionalMessages.add(messageId);
    }
    const settled = Date.now() - this.openedAt > BROKEN_AFTER_MS;
    const blind =
      !!pageId &&
      settled &&
      messages.length === 0 &&
      !!this.adapter.expectsMessages?.(new URL(location.href));
    const resolved = this.resolve(messages, blind, sought);
    this.resolved = new Map(resolved.map((r) => [r.mark.id, r]));
    this.painter.paint(
      resolved
        .filter((r) => r.mark.quote)
        .map((r) => ({ color: r.mark.color, range: r.range, noted: !!r.mark.note })),
    );

    // The ink on a mark depends on the page under it, because a mark is
    // transparent and the words end up sitting on both. Told here rather than
    // read by the painter, so there is one answer to how dark the page is.
    const pageDark = this.theme === 'system' ? isDarkPage() : this.theme === 'dark';
    this.painter.setPageDark(pageDark);

    const cardStillValid = card && this.marks.some((m) => m.id === card.markId);
    const outlines = this.resolveImages();
    for (const { id } of this.marks) {
      if (!this.resolved.has(id) && !this.images.has(id)) continue;
      this.seen.add(id);
      this.sought.delete(id);
    }
    void this.recordLandings();
    this.setState({
      outlines,
      items: sortByOrder(this.marks).map((mark) => ({
        mark,
        found: this.resolved.has(mark.id) || this.images.has(mark.id),
        sought: this.sought.has(mark.id),
      })),
      card: cardStillValid ? { ...card, position: this.cardPosition(card.markId) } : null,
      health: blind ? 'no-messages' : 'ok',
      settled: settled && this.unlooked.size === 0,
      // "System" means matching the page we're sitting on, which is what looks right in context.
      dark: pageDark,
    });
  }

  /**
   * Every highlight that can be found on the page as it is.
   *
   * In its own message first, which is the cheap and the certain way. What was
   * kept from outside any message is then looked for on the page as a whole,
   * and so is everything else on the day no message can be recognised: the
   * words are usually still there even when the thing around them has been
   * rebuilt.
   */
  private resolve(messages: MessageRef[], blind: boolean, sought?: string): ResolvedMark[] {
    const rested = performance.now() >= this.restUntil;
    // From the first look and not from the start of the pass. Reading a long
    // page, or one with every word in its own element, took the whole slice
    // before anything had been looked for, so an edited passage never was,
    // and the page was read again every tenth of a second for ever.
    let began: number | undefined;
    const options = {
      remembered: this.remembered,
      approximate: ({ id }: Mark) => {
        if (id === sought) return true;
        const now = performance.now();
        if (!rested || now < (this.lookAgainAt.get(id) ?? 0)) return false;
        // Nothing has changed since the last look, so neither would the answer.
        if ((this.lookedAt.get(id) ?? -1) >= this.changedAt) return false;
        began ??= now;
        return now - began < LOOK_SLICE_MS;
      },
    };
    const outside = (mark: Mark) => mark.message?.index === OUTSIDE;
    const looks = [
      resolveMarks(
        this.marks.filter((mark) => !outside(mark)),
        messages,
        (m) => this.adapter.getContentRoot(m),
        options,
      ),
    ];
    const placed = new Set(looks[0]!.resolved.map((each) => each.mark.id));
    const elsewhere = this.marks.filter(
      (mark) => outside(mark) || (blind && mark.quote && !placed.has(mark.id)),
    );
    if (elsewhere.length > 0) {
      looks.push(resolveMarks(elsewhere, [wholePage()], (m) => m.el, options));
    }
    this.pace(looks);
    return looks.flatMap((look) => look.resolved);
  }

  /** Decides when to look again for what there was no time to look for. */
  private pace(looks: Resolution[]): void {
    const now = performance.now();
    const skipped = looks.flatMap((look) => look.skipped.map((mark) => mark.id));
    const spent = looks.flatMap((look) => [...look.cost.approximate]);
    // Shared between all of them, so forty lost highlights take no more of the
    // page's time than one does.
    const between = spent.length + skipped.length;
    for (const [id, ms] of spent) {
      this.lookAgainAt.set(id, now + Math.max(LOOK_AGAIN_MS, ms * between * LOOK_SHARE));
      this.lookedAt.set(id, Date.now());
    }
    if (spent.length > 0) {
      const total = looks.reduce((sum, look) => sum + look.cost.total, 0);
      this.restUntil = now + Math.max(LOOK_PAUSE_MS, total * LOOK_REST);
    }
    this.unlooked = new Set(skipped.filter((id) => !this.lookAgainAt.has(id)));

    clearTimeout(this.nextLook);
    // The page may hold still from here on, and then nothing else would ask.
    // Only for one never looked for, or looked for before the page last
    // changed: on a still page the answer would be the same, and asking it
    // again kept the page busy for as long as it was open.
    const waiting = skipped.filter((id) => (this.lookedAt.get(id) ?? -1) < this.changedAt);
    if (waiting.length === 0) return;
    const soonest = Math.min(...waiting.map((id) => this.lookAgainAt.get(id) ?? 0));
    this.nextLook = this.ctx.setTimeout(
      () => this.refresh(),
      Math.max(LOOK_PAUSE_MS, soonest - now, this.restUntil - now),
    );
  }

  private cardPosition(markId: string): NoteCardState['position'] {
    const outline = this.state.outlines.find((each) => each.markId === markId);
    if (outline) {
      const below = outline.top + outline.height + CARD_GAP;
      return below + CARD_HEIGHT <= innerHeight
        ? { top: below, left: outline.left }
        : { top: Math.max(CARD_GAP, outline.top - CARD_GAP - CARD_HEIGHT), left: outline.left };
    }
    const range = this.resolved.get(markId)?.range;
    if (!range) return null;
    const rects = range.getClientRects();
    const first = rects[0];
    const last = rects[rects.length - 1];
    if (!first || !last) return null;
    const fitsBelow = last.bottom + CARD_GAP + CARD_HEIGHT <= innerHeight;
    const top = fitsBelow ? last.bottom + CARD_GAP : first.top - CARD_GAP - CARD_HEIGHT;
    return {
      top: clamp(top, CARD_GAP, innerHeight - CARD_HEIGHT - CARD_GAP),
      left: clamp(last.left, CARD_GAP, innerWidth - CARD_WIDTH - CARD_GAP),
    };
  }

  private captureSelection = (): void => {
    if (this.state.enabled) this.readSelection();
  };

  private readSelection(): void {
    const selection = window.getSelection();
    if (!this.state.pageId || !selection || selection.isCollapsed || !selection.rangeCount) {
      this.clearSelectionDraft();
      return;
    }
    const range = selection.getRangeAt(0);
    const messages = this.adapter.getMessages();
    const containing = (node: Node) =>
      messages.find((m) => this.adapter.getContentRoot(m).contains(node));
    const first = containing(range.startContainer);
    const last = containing(range.endContainer);
    const one = first ?? last;
    // Every message the selection reaches into, whichever end it is at.
    const touched = messages.filter((each) => range.intersectsNode(this.adapter.getContentRoot(each)));
    // Both ends in the same message, or one end dragged out into its margin
    // and nothing else on the way. Letting go on the buttons under the next
    // reply has both replies in between, and keeping the first of them
    // quietly dropped the rest of what was on the screen.
    const within =
      one && (first === last || ((!first || !last) && touched.every((each) => each === one)))
        ? one
        : undefined;
    const message = within ?? (canBeMarked(range) ? wholePage() : undefined);
    if (!message) {
      this.clearSelectionDraft();
      return;
    }

    const index = buildTextIndex(within ? this.adapter.getContentRoot(within) : message.el);
    const span = spanFromRange(index, range);
    if (!span || !index.text.slice(span.start, span.end).trim()) {
      this.clearSelectionDraft();
      return;
    }

    // Asked of the replies it reaches into, never of the page standing in for
    // one: the page holds the reply being written, and asking it refused
    // finished words, and a report beside the chat, for as long as one was.
    const streaming = (within ? [within] : touched).some((each) => this.adapter.isStreaming(each));
    this.pending = { message, index, span, range: range.cloneRange(), streaming };
    this.setState({
      selection: { ...placeFor(range), streaming },
      card: cardAfterSelecting(this.state.card),
    });
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') this.mouseDown = true;
  };

  private onPointerUp = (): void => {
    this.mouseDown = false;
  };

  private clearSelectionDraft = (): void => {
    this.tookFrom = null;
    if (!this.pending && !this.state.selection) return;
    this.pending = null;
    this.setState({ selection: null });
  };

  /** A plain click on highlighted text opens that highlight's note. */
  private onClick = (event: MouseEvent): void => {
    if (!this.state.enabled || event.button !== 0 || !event.isTrusted) return;
    const ignored = event
      .composedPath()
      .some((node) => node instanceof Element && (node.localName === UI_TAG || node.matches(INTERACTIVE)));
    if (ignored) return;
    // 26: Alt and a click takes the whole paragraph, whether or not something
    // is selected already, so a drag that went wrong is one click from the
    // passage you meant rather than a drag to do again. 26a: another one,
    // while the bar is still up, grows the run to reach it.
    if (event.altKey && this.selectWholeBlock(event.target)) return;
    if (!window.getSelection()?.isCollapsed) return;
    const markId = this.markAt(event.clientX, event.clientY);
    if (markId) this.openCard(markId);
  };

  /**
   * 26: select the paragraph under the pointer, and let everything downstream
   * believe it was dragged.
   *
   * It sets the selection and calls the ordinary capture rather than making a
   * highlight itself. That is the whole design: the bar, the pens, the note
   * pad, what a space does with it and what gets stored are one path, reached
   * two ways, so a paragraph taken this way cannot drift from one dragged by
   * hand. Returns whether it found a paragraph, so a plain Alt-click on the
   * page's furniture falls through to what a click already does.
   *
   * 26a: and while the bar is still up, the next Alt-click grows the run from
   * where it started rather than starting again, in either direction. The
   * anchor is only trusted while it is still in this message, so a reply that
   * rewrote itself mid-stream starts the run again instead of reaching for a
   * paragraph that is no longer there.
   */
  private selectWholeBlock(target: EventTarget | null): boolean {
    if (!(target instanceof Node)) return false;
    const message = this.adapter
      .getMessages()
      .find((each) => this.adapter.getContentRoot(each).contains(target));
    if (!message) return false;
    const root = this.adapter.getContentRoot(message);
    const block = blockAt(target, root);
    if (!block) return false;
    const from = this.tookFrom && root.contains(this.tookFrom) ? this.tookFrom : block;
    const range = rangeOverBlocks(from, block);
    const selection = window.getSelection();
    if (!range || !selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    // Directly rather than waiting for selectionchange, which is async: the
    // bar should be up by the time the finger leaves the button.
    this.captureSelection();
    // After the capture, because that is what cleared it. Only where the
    // capture took: a paragraph with no words in it puts no bar up, and there
    // is nothing to grow from.
    this.tookFrom = this.pending ? from : null;
    return true;
  }

  private markAt(x: number, y: number): string | undefined {
    // Pictures first: an outline sits over an image, and an image is usually
    // inside something that also holds text.
    for (const outline of this.state.outlines) {
      if (
        x >= outline.left &&
        x <= outline.left + outline.width &&
        y >= outline.top &&
        y <= outline.top + outline.height
      ) {
        return outline.markId;
      }
    }
    for (const { mark, range } of this.resolved.values()) {
      if (!mark.quote) continue;
      for (const rect of range.getClientRects()) {
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return mark.id;
      }
    }
    return undefined;
  }

  private onKeyUp = (event: KeyboardEvent): void => {
    if (!this.state.enabled || !event.isTrusted) return;
    if (event.key === 'Escape') {
      this.dismiss();
    } else if (event.altKey && event.shiftKey && (event.code === 'KeyH' || event.code === 'KeyN')) {
      // Asked again rather than trusting that the bar is still up, and in the
      // pen you used last, which is the one the bar's own Note reaches for.
      this.captureSelection();
      void this.highlight(penToUse(this.state.pens, this.state.lastPen), {
        withNote: event.code === 'KeyN',
      });
    } else if (event.altKey && event.shiftKey && (event.code === 'ArrowDown' || event.code === 'ArrowUp')) {
      this.step(event.code === 'ArrowDown' ? 1 : -1);
    } else if (event.shiftKey || event.key.startsWith('Arrow')) {
      this.captureSelection();
    }
  };

  // Scroll events already arrive at most once per frame, so updating right away is cheap.
  //
  // The bar goes with the words. It used to close, which took it away from
  // somebody who had only nudged the page, and from a keyboard every time,
  // because tabbing towards it is what scrolled.
  private onViewportChange = (): void => {
    const { card, selection, outlines } = this.state;
    if (!card && !selection && outlines.length === 0) return;
    if (selection && this.pending) {
      const place = placeFor(this.pending.range);
      const onScreen = place.bottom > 0 && place.top < innerHeight;
      if (onScreen) this.setState({ selection: { ...selection, ...place } });
      else this.clearSelectionDraft();
    }
    // Outlines first: a picture's bar is placed by where its outline is.
    if (outlines.length > 0) this.setState({ outlines: this.resolveImages() });
    if (card?.position) {
      this.setState({ card: { ...card, position: this.cardPosition(card.markId) } });
    }
  };

  private notify(notice: string): void {
    this.setState({ notice });
    this.ctx.setTimeout(() => {
      if (this.state.notice === notice) this.setState({ notice: null });
    }, NOTICE_MS);
  }

  /**
   * On or off, from the switch in the popup.
   *
   * `refresh` already knows both halves: off clears the paint and the view and
   * keeps every highlight saved, on resolves them against the page again. So
   * turning Kona back on puts the page back as it was rather than needing a
   * reload, which is the difference between a pause and a reinstall.
   */
  private setEnabled(on: boolean): void {
    if (this.state.enabled === on) return;
    this.setState({ enabled: on });
    this.refresh();
  }

  private setState(patch: Partial<ViewState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
}

/**
 * What a search through a chat came to: the words, or why not. `stopped` is
 * somebody scrolling for themselves, `unfinished` is time running out or a
 * reply passed before its words arrived, and only `absent` means it saw all of
 * it and they are not there.
 */
type Search = Range | 'stopped' | 'unfinished' | 'absent';

/** Where a scroller's view begins on the screen. The page's is the top of it. */
function viewTopOf(scroller: Element): number {
  return scroller === document.scrollingElement
    ? 0
    : scroller.getBoundingClientRect().top + scroller.clientTop;
}

function delay(ctx: ContentScriptContext, ms: number): Promise<void> {
  return new Promise((resolve) => ctx.setTimeout(() => resolve(), ms));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Whether two addresses are the same place in an app that keeps its place
 * after a `#`. To everything that files highlights they are one page.
 */
function sameRoute(one: string, two: string): boolean {
  const route = (address: string) => /#(!?\/[^?]*)/.exec(address)?.[1] ?? '';
  return route(one) === route(two);
}

function isDarkPage(): boolean {
  for (const el of [document.body, document.documentElement]) {
    const [r, g, b, alpha = 1] = (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
    if (r === undefined || g === undefined || b === undefined || alpha === 0) continue;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
  }
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Keeping the picture itself, not a link to it (18).
 *
 * Showing it later by its original address would fetch it from the site it
 * came from every time the library was opened, which tells that host what you
 * kept, and decision 6 forbids a request made on account of a page you read.
 * So the bytes are copied here, scaled down, and stored on the device.
 *
 * Two routes, and the order matters. The picture is already decoded in the
 * page, so drawing it to a canvas costs nothing and asks nobody. That fails
 * for a picture served from another host without CORS headers, because the
 * canvas is then tainted and refuses to give its bytes up: a browser rule, not
 * a Kona one. The second try is an ordinary fetch, which many image hosts do
 * allow. It asks for the copy the browser already has before it asks the host,
 * and sends neither cookies nor the page's address. It is the one request Kona
 * ever makes on account of something you read, it happens only when you keep a
 * picture yourself, and the privacy policy says so.
 *
 * **And where both fail, the highlight is kept anyway, without the picture.**
 * That is the honest answer rather than a broken image or a link that phones
 * home: what Kona has then is the words near it, which is what makes it
 * findable, and it says so once rather than pretending.
 */
async function keepACopy(img: HTMLImageElement, markId: string): Promise<boolean> {
  const bytes = (await fromCanvas(img)) ?? (await fromFetch(img.currentSrc || img.src));
  if (!bytes) return false;
  try {
    await storage.setItem(imageKey(markId), bytes);
    return true;
  } catch {
    // Out of room on the device. The highlight still exists; the picture does
    // not, and it says so like any other picture it could not keep.
    return false;
  }
}

/** The quick way: it is already decoded on the page, so nothing is requested. */
async function fromCanvas(img: HTMLImageElement): Promise<string | null> {
  try {
    const natural = { width: img.naturalWidth, height: img.naturalHeight };
    if (!natural.width || !natural.height) return null;
    const size = scaleTo(natural.width, natural.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(img, 0, 0, size.width, size.height);
    // Throws on a tainted canvas, which is the cross-origin case.
    return canvas.toDataURL(KEPT_AS, KEPT_QUALITY);
  } catch {
    return null;
  }
}

/** The second try, for a picture the canvas would not give up. */
async function fromFetch(src: string): Promise<string | null> {
  try {
    const response = await fetch(src, {
      cache: 'force-cache',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) return null;
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    const size = scaleTo(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    return canvas.toDataURL(KEPT_AS, KEPT_QUALITY);
  } catch {
    return null;
  }
}

/**
 * The words nearest a picture, when it has no caption and no alt text.
 *
 * Walks out from the picture rather than taking the whole page: the paragraph
 * it sits in, or its figure, or the block above it. A page's worth of text
 * attached to one chart would make that chart match everything.
 */
function nearestWords(img: HTMLImageElement): string {
  let at: Element | null = img.parentElement;
  for (let up = 0; up < 4 && at; up += 1) {
    const text = at.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (text.length > 2) return text.slice(0, 300);
    at = at.parentElement;
  }
  const before = img.previousElementSibling ?? img.parentElement?.previousElementSibling;
  return (before?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
}
