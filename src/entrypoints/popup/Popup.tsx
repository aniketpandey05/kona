import { browser } from '#imports';
import { useEffect, useState } from 'preact/hooks';
import type { RuntimeMessage } from '../../core/messages';
import { loadPaused, savePaused } from '../../core/pause';
import { REPORT_URL } from '../../core/report';
import { canRunOn, covers } from '../../core/sites';
import { loadTheme, saveTheme, type Theme } from '../../core/theme';
import { watchSystemTheme } from '../../core/showing';
import { KonaMark } from '../../ui/KonaMark';
import { ThemeSwitch } from '../../ui/ThemeSwitch';

/**
 * The popup, as 3e leaves it: **this site, and whether Kona may read it.**
 *
 * It survives for one reason. `browser.permissions.request` must be called
 * from an extension page on a user gesture: a content script cannot ask, and
 * on a site Kona is not yet allowed on there is no content script at all, so
 * the toolbar button has to open *something*.
 *
 * What went, and why:
 *
 * - **The built-in sites.** Nothing is built in. Preloading the chat sites is
 *   a treadmill (every new chat product is a release), wrong by default for
 *   everybody who does not use them, and claims four origins before you have
 *   highlighted anything.
 * - **The list of sites you have added.** Fine at three and unreadable at
 *   twenty, and twenty is the success case. A list that gets worse the more
 *   you use the product is the wrong list: and the browser already draws it,
 *   authoritatively, on its own extensions screen.
 * - **The soft switch, per site.** `local:disabled-sites` was a second list
 *   that could disagree with the browser's: revoke a site from the browser's
 *   screen and Kona's copy never heard, so the popup went on offering a switch
 *   for a site it could no longer touch. With nothing built in, *allowed* and
 *   *on* collapse into one fact and the second list has no reason to exist.
 *
 * What came back, and why it is not that switch: **off, everywhere.** One
 * boolean has no list to disagree with, so 3e's objection does not reach it.
 * Which sites Kona may read is still the browser's word alone; this says only
 * whether Kona is listening on them. It is here because selecting text is not
 * a request to highlight it, and somebody who is copying, searching or keeping
 * their place should be able to stop the bar without handing a permission
 * back and being asked for it again afterwards.
 */
const send = (message: RuntimeMessage) => browser.runtime.sendMessage(message);
const patternFor = (url: URL) => `${url.protocol}//${url.hostname}/*`;

export function Popup() {
  const [url, setUrl] = useState<URL | null>(null);
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState<string[]>([]);
  const [paused, setPaused] = useState(false);
  const [theme, setTheme] = useState<Theme>('system');

  const refresh = async () => {
    setAllowed(((await send({ type: 'list-sites' })) as string[]) ?? []);
  };

  useEffect(() => {
    void (async () => {
      const [active] = await browser.tabs.query({ active: true, currentWindow: true });
      try {
        setUrl(active?.url ? new URL(active.url) : null);
      } catch {
        setUrl(null);
      }
      setPaused(await loadPaused());
      setTheme(await loadTheme());
      await refresh();
      setReady(true);
    })();
  }, []);

  /**
   * Written, then shown. Every open tab is watching this key, so the pages
   * behind the popup go quiet together rather than one at a time as you
   * happen to visit them.
   */
  const togglePause = async () => {
    const next = !paused;
    await savePaused(next);
    setPaused(next);
  };

  /**
   * The popup is where this gets set, because it is the only page of Kona's
   * own that is always one click away. `applyTheme` runs off the same key in
   * `main.tsx`, so writing it repaints this window and the welcome page both.
   *
   * It is a separate preference from the web library's: that one is
   * `localStorage` on another origin, and no extension API hands a web page's
   * storage over. Two surfaces, two switches, each honest about itself.
   */
  const pickTheme = async (next: Theme) => {
    await saveTheme(next);
    setTheme(next);
  };

  // While the choice is to follow the system, the icon has to change when the
  // system does.
  const [, redrawForSystem] = useState(0);
  useEffect(() => watchSystemTheme(() => redrawForSystem((n) => n + 1)), []);

  const hostname = url?.hostname ?? '';
  const pattern = url && canRunOn(url) ? patternFor(url) : null;
  const on = url ? allowed.some((each) => covers(each, url.href)) : false;
  // Some browsers can allow every site at once, from their own screen. This
  // site cannot be handed back out of that, so there is no switch to offer.
  const byWiderGrant = on && pattern !== null && !allowed.includes(pattern);
  // An address is all there is to go on: the browser's viewer is privileged,
  // and nothing can be asked of the page itself.
  const isPdf = /\.pdf$/i.test(url?.pathname ?? '');

  /**
   * One switch, and it is the permission itself. Turning it on asks the
   * browser; turning it off hands the permission back, so Kona's idea of where
   * it may run and the browser's cannot drift apart.
   *
   * Whatever was answered, what is drawn next is what the browser then says.
   * A switch that had been pressed stayed on after *Deny*, which is the one
   * moment somebody is looking at it to find out.
   */
  const toggle = async () => {
    if (!pattern) return;
    const site = { origins: [pattern] };
    try {
      if (on) await browser.permissions.remove(site);
      else await browser.permissions.request(site);
      await send({ type: 'sites-changed' });
    } catch (error) {
      console.warn('[kona]', error);
    }
    await refresh();
  };

  return (
    <main class="pop">
      <h1>
        <KonaMark size={24} />
        Kona
        <ThemeSwitch theme={theme} onTheme={(next) => void pickTheme(next)} class="pop-theme" />
      </h1>

      {!ready ? (
        <p class="pop-note">Loading…</p>
      ) : !url ? (
        <p class="pop-note">Couldn't tell which page this is. Close this and click the icon again.</p>
      ) : !pattern ? (
        <p class="pop-note">
          Kona can't run on this page. Browsers keep extensions out of their own pages, their
          stores and their PDF viewer. In a PDF you can still select something, right-click it and
          keep the words.
        </p>
      ) : byWiderGrant ? (
        <p class="pop-note">
          Kona is allowed on <strong>{hostname}</strong>, because your browser lets it read more
          than this one site. To change that, open Kona in your browser's own list of extensions.
        </p>
      ) : (
        <label class="pop-toggle">
          <input type="checkbox" checked={on} onChange={() => void toggle()} />
          <span class="pop-switch" aria-hidden="true" />
          <span class="pop-what">
            Highlight on <strong>{hostname}</strong>
          </span>
        </label>
      )}

      {ready && pattern && isPdf && (
        <p class="pop-hint">
          This looks like a PDF. Where your browser shows one itself, Kona cannot run in it: select
          something, right-click it and choose Highlight with Kona. That keeps the words.
        </p>
      )}

      {ready && pattern && !on && !paused && (
        <p class="pop-hint">
          Your browser will ask you to allow this site. Nothing happens until you do. What you keep
          stays in this browser: the passage, your note, and the page's address and title.
        </p>
      )}

      {/*
        Off, everywhere. Separate from the switch above because it answers a
        different question: that one is which sites Kona may read, this one is
        whether it is listening at all.
      */}
      {ready && (
        <section class="pop-pause">
          <label class="pop-toggle">
            <input type="checkbox" checked={!paused} onChange={() => void togglePause()} />
            <span class="pop-switch" aria-hidden="true" />
            <span class="pop-what">Kona is {paused ? 'off' : 'on'}</span>
          </label>
          <p class="pop-hint">
            {paused
              ? 'No bar when you select, and nothing painted, on every site. Your highlights are all still here and come back when you turn it on.'
              : 'Turn it off and Kona stops offering: no bar when you select anything. Nothing is deleted, on any site.'}
          </p>
        </section>
      )}

      {/*
        One way in, and it has to go through the background. A plain <a> here
        navigates the popup itself, which is a 320px window. `open-library`
        opens a real tab, or focuses the one already open, and since 3c the
        library is the web app, at an ordinary address.

        What it says is inside the door, rather than in a paragraph beneath it:
        the two switches above each have a line explaining them, and a third
        line under a third box made this read as a list of three settings. It
        is not a setting. It is the way to the highlights.
      */}
      <section class="pop-open">
        <button
          class="pop-library"
          onClick={() => {
            void send({ type: 'open-library' });
            window.close();
          }}
        >
          <span>
            <span class="pop-library-name">Library</span>
            <span class="pop-library-hint">Your highlights and your spaces, in a tab.</span>
          </span>
        </button>
      </section>

      {/* Kona sends nothing by itself, so this is the only way anybody finds
          out. Last and quiet: it is for the day something is wrong. */}
      <p class="pop-hint pop-report">
        Something not working?{' '}
        <a href={REPORT_URL} target="_blank" rel="noopener noreferrer">
          Tell us
        </a>
      </p>
    </main>
  );
}
