import { bridgeMatches, konaAppUrl } from '../core/bridge';
import { browser, defineBackground, storage } from '#imports';
import type { PendingJump, RuntimeMessage } from '../core/messages';
import { SITE_SCRIPTS, WEB_SCRIPT, canRunOn, covers, scriptFileFor, scriptsForOrigins } from '../core/sites';
import { pageAt, refiled } from '../adapters';
import { captureSelection } from '../core/capture';
import { fileIntoActiveSpace } from '../core/activeSpace';
import { linkToMark } from '../core/link';
import { loadPalette } from '../core/palette';
import { loadPaused } from '../core/pause';
import { mergeDuplicatePages, upsertMark } from '../core/store';
import type { Mark } from '../core/types';


const WELCOME_PAGE = '/welcome.html';
const MENU_ID = 'highlight-selection';
const IMAGE_MENU_ID = 'highlight-image';
const pendingKey = (tabId: number) => `pending-jump:${tabId}`;

/**
 * Safari on iPhone and iPad has no right-click, so it ships no contextMenus
 * API either, and a phone has no windows to bring forward. Reaching straight
 * through a missing one would throw while the background script was still
 * starting up, before a single listener was attached, taking the whole
 * extension down with it. So both are read once, here, and everything that
 * uses them does nothing where they do not exist.
 */
const menus: typeof browser.contextMenus | undefined = browser.contextMenus;
const windows: typeof browser.windows | undefined = browser.windows;

export default defineBackground(() => {
  // Keep the list of user-enabled sites and the script registered for them in step.
  browser.runtime.onInstalled.addListener((details) => {
    void syncWebSites();
    // 4: it opens until it has been *finished*, not until it has been opened.
    // Setup abandoned halfway resumes, the way a phone's does; only setup that
    // reached the end stops coming back. So this asks the flag rather than the
    // reason, and an install that was closed early is met again on the next
    // update rather than never.
    void openWelcomeUnlessFinished();
    // Page identity stopped counting tracking parameters, so highlights saved
    // under `?utm_source=...` belong somewhere else now, and so do the first
    // highlights anybody made in a chat before 1.8. Nothing was lost when the
    // rule changed, but it stays unreachable until this has run.
    if (details.reason === 'update') {
      void mergeDuplicatePages();
    }
  });
  browser.runtime.onStartup.addListener(() => void syncWebSites());
  browser.permissions.onAdded.addListener(() => void syncWebSites(true));
  browser.permissions.onRemoved.addListener(() => void syncWebSites());

  menus?.onClicked.addListener((info, tab) => {
    if (info.menuItemId === MENU_ID) void keepSelection(info, tab?.id);
    if (info.menuItemId === IMAGE_MENU_ID && tab?.id !== undefined && info.srcUrl) {
      // Only the page can do this one: the bytes have to be copied out of the
      // picture that is already decoded there (18), so unlike a selection
      // there is no fallback for a page Kona cannot run in.
      void browser.tabs
        .sendMessage(tab.id, { type: 'highlight-image', src: info.srcUrl } satisfies RuntimeMessage)
        .catch(() => undefined);
    }
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Answered whatever happens. A popup that never hears back goes on showing
    // what was true before you pressed the button.
    void handle(message as RuntimeMessage, sender.tab?.id).then(sendResponse, (error: unknown) => {
      console.warn('[kona]', error);
      sendResponse(null);
    });
    return true;
  });
});

async function handle(message: RuntimeMessage, senderTabId: number | undefined) {
  switch (message.type) {
    case 'open-mark':
      return openMark(message.mark);
    case 'take-pending-jump':
      return takePendingJump(senderTabId);
    case 'list-sites':
      return enabledSites();
    case 'sites-changed':
      return syncWebSites(true);
    case 'open-library':
      return openLibrary(message.site);
    case 'open-space':
      return openSpace(message.spaceId);
    default:
      return null;
  }
}

/**
 * The sites the user allowed, as match patterns.
 *
 * 3e: every one of them, with nothing filtered out, because nothing is built
 * in any more. What the browser has granted is the whole truth about where
 * Kona may run, there is no second list for it to disagree with.
 *
 * Except one. Chrome counts the address of a content script in the manifest as
 * allowed, so Kona's own library came back in this list as a site somebody had
 * switched on, and Kona offered to highlight the highlights.
 */
async function enabledSites(): Promise<string[]> {
  const granted = await browser.permissions.getAll();
  return (granted.origins ?? []).filter((origin) => !ownPages().includes(origin));
}

const ownPages = () => bridgeMatches(import.meta.env.DEV);

/**
 * One registration at a time, in the order they were asked for.
 *
 * Allowing a site says so twice, once from the browser and once from the
 * popup, and both of them used to read what was registered before either had
 * written anything. The second then threw on a script that was already there,
 * which is how the popup came to wait for an answer it never got.
 */
let syncing: Promise<unknown> = Promise.resolve();
function syncWebSites(startOnActiveTab = false): Promise<null> {
  const run = () => registerSites(startOnActiveTab);
  const next = syncing.then(run, run);
  syncing = next;
  return next;
}

/**
 * Registers exactly the scripts the allowed sites need, and nothing else.
 *
 * Every content script is registered at runtime now (3e), including the three
 * that know the chat sites. A site Kona has an adapter for gets that adapter;
 * everything else gets the plain-page one. Registering the wrong one is the
 * quiet failure here: ChatGPT would still highlight, but as an ordinary
 * page, and stop understanding a conversation, so which script owns which
 * host is decided in `core/sites.ts`, under test.
 */
async function registerSites(startOnActiveTab: boolean): Promise<null> {
  const matches = await enabledSites();
  const wanted = scriptsForOrigins(matches, ownPages());
  const wantedIds = new Set(wanted.map((each) => each.id));
  const allIds = [...SITE_SCRIPTS.map((each) => each.id), WEB_SCRIPT.id];

  const registered = await browser.scripting
    .getRegisteredContentScripts({ ids: allIds })
    .catch(() => []);
  const registeredIds = new Set(registered.map((each) => each.id));

  // Anything granted and then taken back leaves a script with nothing to run
  // on. Unregister it rather than leave it matching an origin Kona no longer
  // holds.
  const stale = [...registeredIds].filter((id) => !wantedIds.has(id));
  if (stale.length) await browser.scripting.unregisterContentScripts({ ids: stale });

  for (const script of wanted) {
    const entry = {
      id: script.id,
      matches: script.matches,
      // Sent even when there are none: an update leaves out what it is not
      // told, and would go on keeping Kona out of a site allowed since.
      excludeMatches: script.excludeMatches,
      js: [script.js],
      runAt: 'document_idle' as const,
      persistAcrossSessions: true,
    };
    if (registeredIds.has(script.id)) await browser.scripting.updateContentScripts([entry]);
    else await browser.scripting.registerContentScripts([entry]);
  }

  await buildMenu(matches);

  // Start highlighting straight away on the page the user just allowed, without a reload.
  if (startOnActiveTab) {
    const [active] = await browser.tabs.query({ active: true, currentWindow: true });
    // Asked first, because this runs twice for one press: once for the browser
    // saying a site was allowed and once for the popup. A second start shuts
    // the first copy down, under somebody who may already be using it.
    if (
      active?.id !== undefined &&
      active.url &&
      allowed(active.url, matches) &&
      !(await tell(active.id, { type: 'are-you-there' }))
    ) {
      await startKona(active.id, active.url);
    }
  }
  return null;
}

/**
 * Starts Kona on a tab that is already open, with the script that knows it.
 *
 * It used to be the ordinary-page script whatever the tab was, so the first
 * things anybody kept in a chat were filed as a web page and were gone from
 * that chat after one reload. Which script owns an address is `core/sites.ts`,
 * the same table the registration above reads.
 */
async function startKona(tabId: number, url: string): Promise<void> {
  // Typed as any file in the build, which is a longer list than these four.
  const files = [`/${scriptFileFor(url)}`] as never[];
  await browser.scripting.executeScript({ target: { tabId }, files }).catch(() => undefined);
}

const allowed = (url: string, origins: readonly string[]) =>
  canRunOn(new URL(url)) &&
  origins.some((origin) => covers(origin, url)) &&
  !ownPages().some((own) => url.startsWith(own.slice(0, -1)));

/**
 * Says something to a tab, and whether Kona was there and did it.
 *
 * Silence counts as no. It is what a page Kona cannot run in sounds like, and
 * a tab whose copy of Kona went away when the extension was updated.
 */
async function tell(tabId: number, message: RuntimeMessage): Promise<boolean> {
  return browser.tabs
    .sendMessage(tabId, message)
    .then((answer) => (answer as { handled?: boolean } | undefined)?.handled === true)
    .catch(() => false);
}

/**
 * Where PDFs are read. Both engines treat their viewer as privileged, so no
 * content script runs there and the menu is the only way in (16).
 *
 * It needs no host permission: the selection arrives with the menu click
 * rather than being read out of the page, which is the documented exception
 * the whole PDF route rests on.
 */
const PDF_PATTERNS = ['*://*/*.pdf', 'file:///*.pdf'];

/**
 * The right-click item appears where highlighting works, and on PDFs, where it
 * is the only thing that does. It is rebuilt whenever the allowed sites change
 * rather than offered everywhere. Where there is no such menu at all, switching
 * a site on carries on without one: losing the menu must not cost you the
 * highlighting.
 */
async function buildMenu(userSites: string[]): Promise<void> {
  if (!menus) return;
  await menus.removeAll();
  menus.create({
    id: MENU_ID,
    title: 'Highlight with Kona',
    contexts: ['selection'],
    // Only where Kona is actually allowed (3e), plus the PDF viewer, which no
    // permission can reach and which a right-click can (16).
    documentUrlPatterns: [...userSites, ...PDF_PATTERNS],
  });
  // A picture is a highlight too (18), and only where Kona runs: the copy is
  // made from the page, so there is nothing a privileged page could offer.
  // With no site allowed it is not made at all, because a menu item given an
  // empty list of places is shown everywhere.
  if (userSites.length === 0) return;
  menus.create({
    id: IMAGE_MENU_ID,
    title: 'Keep this picture with Kona',
    contexts: ['image'],
    documentUrlPatterns: userSites,
  });
}

/**
 * Keeping what was selected when the menu fired.
 *
 * The page's own content script is asked first, because where there is one it
 * can do the whole job: find the passage in the document, paint it, and store
 * where it sits so it can be found again. Only when nothing answers, which is
 * what a privileged page sounds like from here, or when it answers that it
 * could not, does the background keep the selection itself. The second is a
 * selection inside a frame, a research report in a chat mostly: the browser
 * hands over the words, and the page's script cannot see them.
 *
 * Asking first rather than deciding by URL is deliberate. A PDF is not the
 * only page Kona cannot run in, and a page that looks like a PDF from its
 * address is not always one.
 */
async function keepSelection(
  info: { selectionText?: string; pageUrl?: string },
  tabId: number | undefined,
): Promise<void> {
  if (tabId !== undefined && (await tell(tabId, { type: 'highlight-selection' }))) return;

  const text = info.selectionText?.trim();
  const url = info.pageUrl;
  if (!text || !url) return;

  // Reached for the same way the menus and the windows are: this file's whole
  // discipline is that an API missing on one platform must not take the
  // extension down, and a title is the most optional thing here.
  const tab =
    tabId === undefined || typeof browser.tabs.get !== 'function'
      ? undefined
      : await browser.tabs.get(tabId).catch(() => undefined);
  const [pen] = await loadPalette();
  // Filed with the conversation where the page is one, the same as anything
  // else kept from it, rather than as a web page of its own.
  const mark = refiled(
    captureSelection({ text, url, title: tab?.title, color: pen ?? 'yellow' }),
  );
  await upsertMark(mark);
  // A space that is active takes what you keep while it is (1a), wherever it
  // was kept from. A PDF is not an exception to that.
  await fileIntoActiveSpace(mark.id);
  if (tabId !== undefined) {
    await browser.tabs
      .sendMessage(tabId, { type: 'kept-words-only' } satisfies RuntimeMessage)
      .catch(() => undefined);
  }
}

/** The only addresses a highlight can have been made at. */
const OPENABLE = new Set(['https:', 'http:', 'file:']);

/**
 * Opens (or re-focuses) the page a highlight belongs to and lands on the words.
 *
 * Says whether it did, because whoever asked has another way to try: the
 * library has an ordinary link to the same place, and following that after
 * this had worked would open the page twice.
 */
async function openMark(mark: Mark): Promise<{ opened: boolean }> {
  if (!OPENABLE.has(new URL(mark.url).protocol)) return { opened: false };
  // Where Kona cannot do the landing the link carries the words, and the
  // browser does what it can with them. Always in a tab of its own, since one
  // that is open already has nobody in it to ask.
  if (!(await canLand(mark))) {
    await browser.tabs.create({ url: linkToMark(mark) });
    return { opened: true };
  }

  const pending: PendingJump = { markId: mark.id, pageId: mark.pageId };
  const existing = await tabShowing(mark);
  if (existing?.id === undefined) {
    const tab = await browser.tabs.create({ url: mark.url });
    if (tab.id !== undefined) await browser.storage.session.set({ [pendingKey(tab.id)]: pending });
    return { opened: true };
  }

  const tabId = existing.id;
  const leaveNote = () => browser.storage.session.set({ [pendingKey(tabId)]: pending });
  // One the browser put to sleep loads again as it comes to the front, and the
  // Kona that starts with it finds the note.
  if (existing.discarded) {
    await leaveNote();
    await focusTab(existing);
    return { opened: true };
  }
  await focusTab(existing);
  if (await tell(tabId, { type: 'jump-to-mark', ...pending })) return { opened: true };
  // Nobody is listening in there: a tab from before the site was allowed, or
  // from before Kona was last updated. The note is left first, because the
  // script being started is what comes looking for it.
  await leaveNote();
  // On a page that is still loading, Kona is on its way already. Starting
  // another would wait for the page, and keep whoever asked waiting so long
  // that it opens a second tab; and the two would compete for the one note.
  if (existing.status !== 'loading') await startKona(tabId, mark.url);
  return { opened: true };
}

/**
 * Whether Kona could take somebody to this highlight, if its page were open.
 *
 * Not on a site it may not run on, nor while it is switched off, when it
 * paints nothing and would scroll the whole page looking. And not to one that
 * was never placed on its page: words shared from a phone, or kept out of a
 * PDF. The browser can still look for those.
 */
async function canLand(mark: Mark): Promise<boolean> {
  if (!mark.message && !mark.image) return false;
  return allowed(mark.url, await enabledSites()) && !(await loadPaused());
}

/**
 * A tab already showing the page a highlight was made on.
 *
 * Asked of the same rule that files highlights, not of the address: matching
 * on the start of one found `/article-2` for something kept on `/article`, and
 * page 3 of a list for something kept on page 2.
 */
async function tabShowing(mark: Mark) {
  const { protocol, hostname } = new URL(mark.url);
  const there = await browser.tabs
    .query({ url: `${protocol}//${hostname}/*` })
    .catch(() => []);
  return there.find((tab) => tab.url && pageAt(tab.url)?.pageId === mark.pageId);
}

async function takePendingJump(tabId: number | undefined): Promise<PendingJump | null> {
  if (tabId === undefined) return null;
  const key = pendingKey(tabId);
  const stored = await browser.storage.session.get(key);
  const pending = stored[key] as PendingJump | undefined;
  if (pending) await browser.storage.session.remove(key);
  return pending ?? null;
}

/**
 * 3c. The library is the web app now, not a page of the extension's. A tab is
 * a tab either way, so nothing about the gesture changes, what changes is
 * that there is one library instead of two that can come to disagree.
 */
/** Opens Welcome unless it has been seen through to the end (4). */
async function openWelcomeUnlessFinished(): Promise<void> {
  if ((await storage.getItem<boolean>('local:welcome-finished')) === true) return;
  await browser.tabs.create({ url: browser.runtime.getURL(WELCOME_PAGE) });
}

async function openLibrary(site?: string): Promise<null> {
  const base = konaAppUrl('', import.meta.env.DEV);
  const url = site ? `${base}?site=${encodeURIComponent(site)}` : base;
  // The trailing * so a library already showing a filter still counts as open.
  const existing = await findTab(`${base}*`);
  if (existing?.id === undefined) {
    await browser.tabs.create({ url });
    return null;
  }
  // It is open on some other filter; point it at the one that was asked for.
  if (site) await browser.tabs.update(existing.id, { url });
  await focusTab(existing);
  return null;
}

async function openSpace(spaceId: string): Promise<null> {
  const base = konaAppUrl('', import.meta.env.DEV);
  const url = `${base}#/spaces/${spaceId}`;
  const existing = await findTab(`${base}*`);
  if (existing?.id === undefined) {
    await browser.tabs.create({ url });
    return null;
  }
  // A spaces tab is already open, on some other space or none. Point it here.
  await browser.tabs.update(existing.id, { url });
  await focusTab(existing);
  return null;
}

async function findTab(url: string) {
  // Querying by URL needs permission for that URL, which we only have for allowed sites.
  return browser.tabs
    .query({ url })
    .then((tabs) => tabs[0])
    .catch(() => undefined);
}

async function focusTab(tab: { id?: number; windowId?: number }): Promise<void> {
  if (tab.id !== undefined) await browser.tabs.update(tab.id, { active: true });
  if (tab.windowId !== undefined) await windows?.update(tab.windowId, { focused: true });
}
