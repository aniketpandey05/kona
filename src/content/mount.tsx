import { createShadowRootUi, type ContentScriptContext } from '#imports';
import { render } from 'preact';
import type { SiteAdapter } from '../adapters/types';
import { HighlightPainter } from '../core/painter';
import { App } from '../ui/App';
// Bundled as text so the styles travel with the script, even on sites registered at runtime.
import styles from '../ui/shadow.css?inline';
import { KonaController, UI_TAG } from './controller';

export async function mountKona(ctx: ContentScriptContext, adapter: SiteAdapter): Promise<void> {
  if (!HighlightPainter.isSupported()) {
    console.warn('[kona] This browser does not support the CSS Custom Highlight API.');
    return;
  }

  const controller = new KonaController(ctx, adapter);
  const ui = await createShadowRootUi(ctx, {
    name: UI_TAG,
    /**
     * Closed, and under a name a page cannot know in advance (UI_TAG): the two
     * together are the promise that a page cannot read your library
     * (DIRECTION.md, decision 3i).
     *
     * It was left at WXT's default, which is open, and open means any script
     * on the page could ask for `shadowRoot` and be given the panel: press its
     * buttons, read every space by name with the notes in it, and delete what
     * was kept there. Adverts included. The bridge was guarded with care and
     * this was the door beside it.
     */
    mode: 'closed',
    position: 'inline',
    // 2h: documentElement rather than body. A transformed, filtered or
    // will-change ancestor becomes the containing block for a fixed child, and
    // the panel would then scroll away with the page. A transform on <html> is
    // much rarer than one on <body>; there is no airtight answer here.
    anchor: 'html',
    append: 'last',
    // Stop key presses inside our UI from reaching the site's keyboard shortcuts.
    isolateEvents: true,
    onMount(container) {
      keepKeysFromPage(ctx, container);
      const style = document.createElement('style');
      style.textContent = styles;
      const root = document.createElement('div');
      container.append(style, root);
      render(<App controller={controller} />, root);
      return root;
    },
    onRemove(root) {
      if (root) render(null, root);
    },
  });
  ui.mount();
  await controller.start();
}

const KEYS = ['keydown', 'keyup', 'keypress'] as const;

/**
 * Keys typed into Kona are Kona's, and the page does not hear them.
 *
 * `isolateEvents` stops them on the way back out of the layer, which is after
 * every listener the page put on the way in. A page that listens there, and
 * asks `composedPath()[0]` whether you are typing in a box, is told only that
 * the key is for Kona's element: with the layer closed it cannot see the box.
 * Shortcut pages took letters out of a note that way, and one that moves the
 * keyboard to its own search box took the whole note.
 *
 * So each key meant for Kona is stopped here, at the window, as early as Kona
 * can be, and a copy is handed straight to whatever has the keyboard inside
 * the layer. The copy never leaves the layer, so nothing outside sees it
 * either. Typing itself is the browser's and goes on as before; what Kona's
 * own handlers prevent is prevented on the real key. A listener the page put
 * on the window before Kona started still hears the key first, because
 * nothing added after it can go ahead of it.
 */
function keepKeysFromPage(ctx: ContentScriptContext, container: HTMLElement): void {
  const layer = container.getRootNode();
  if (!(layer instanceof ShadowRoot)) return;
  for (const type of KEYS) {
    ctx.addEventListener(
      window,
      type,
      (event: KeyboardEvent) => {
        // A browser names Kona's element here, as it does to the page. One
        // that does not hide what a closed root holds names the box itself.
        const { target } = event;
        if (target !== layer.host && !(target instanceof Node && layer.contains(target))) return;
        event.stopImmediatePropagation();
        const copy = new KeyboardEvent(event.type, {
          key: event.key,
          code: event.code,
          location: event.location,
          repeat: event.repeat,
          isComposing: event.isComposing,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          metaKey: event.metaKey,
          charCode: event.charCode,
          keyCode: event.keyCode,
          view: event.view,
          bubbles: true,
          cancelable: event.cancelable,
          composed: false,
        });
        (layer.activeElement ?? container).dispatchEvent(copy);
        if (copy.defaultPrevented) event.preventDefault();
      },
      { capture: true },
    );
  }
}
