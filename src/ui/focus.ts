import { useLayoutEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';

/**
 * What has the keyboard, asked from inside Kona's own layer.
 *
 * The document only ever answers with the layer itself, so this asks whatever
 * root the element is really in.
 */
export function focusedNear(el: Element | null): HTMLElement | null {
  const root = el?.getRootNode() as Document | ShadowRoot | undefined;
  const focused = root?.activeElement;
  return focused instanceof HTMLElement && focused !== document.body ? focused : null;
}

/** What has it on the page itself, with nothing in Kona's layer holding it. */
function focusedOnPage(el: Element | null): HTMLElement | null {
  const focused = document.activeElement;
  const root = el?.getRootNode();
  if (root instanceof ShadowRoot && focused === root.host) return null;
  return focused instanceof HTMLElement && focused !== document.body ? focused : null;
}

/**
 * Whether the keyboard is in here because somebody is using one.
 *
 * Pressing a button with a mouse puts the keyboard on it as well, and that is
 * not a request to keep it: the next Space is meant for the page. Only worth
 * asking as the keyboard arrives. Any key pressed afterwards, Escape among
 * them, makes the browser answer yes.
 */
function heldByKeyboard(box: Element | null): HTMLElement | null {
  const focused = focusedNear(box);
  return focused && box?.contains(focused) && focused.matches(':focus-visible') ? focused : null;
}

/** Kona's own standing place: the panel when it is open, the mark when not. */
function standingPlace(near: Document | ShadowRoot | null): HTMLElement | null {
  return near?.querySelector<HTMLElement>('.kona-panel, .kona-rest') ?? null;
}

/**
 * Give the keyboard back when something that took it goes away.
 *
 * A bar or a note pad that closes takes its buttons with it, and a keyboard
 * sitting on one of them is dropped at the top of somebody else's page. So
 * whatever had it when this arrived gets it again, on the page or in here. If
 * that has gone too, as a deleted highlight's row has, Kona itself gets it:
 * the top of the page is the one place nobody was.
 */
export function useFocusBack(box: RefObject<HTMLElement>): void {
  const before = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const here = box.current;
    const layer = (here?.getRootNode() ?? null) as Document | ShadowRoot | null;
    const had = focusedNear(here) ?? focusedOnPage(here);
    if (had && !here?.contains(had)) before.current = had;
    return () => {
      // Only where the keyboard was in here. Somebody who has since clicked
      // into the page does not want to be pulled out of it.
      if (!here?.contains(focusedNear(here)) || !before.current) return;
      const back = before.current.isConnected ? before.current : standingPlace(layer);
      back?.focus({ preventScroll: true });
    };
  }, []);
}

/**
 * Keep the keyboard in here when the button it was on is replaced.
 *
 * Some presses take away what was pressed: choosing a space removes the list
 * of them, and keeping a highlight out of one removes the × that did it. The
 * screen is still there, so the keyboard moves to what `pick` says instead.
 *
 * Hands back what it is holding: something only while a keyboard is being used
 * in here.
 */
export function useFocusKept(
  box: RefObject<HTMLElement>,
  pick: (box: HTMLElement) => HTMLElement | null,
): { readonly current: HTMLElement | null } {
  const held = useRef<HTMLElement | null>(null);
  const heard = useRef<HTMLElement | null>(null);
  const arrive = useRef(() => {
    held.current = heldByKeyboard(heard.current);
  }).current;
  const leave = useRef(() => {
    const was = held.current;
    // Taking an element away says goodbye to it as well, and only afterwards
    // can the two be told apart: by then it is no longer in the page.
    queueMicrotask(() => {
      if (held.current === was && was?.isConnected) held.current = null;
    });
  }).current;

  // After every drawing, because the panel's box comes and goes with it.
  useLayoutEffect(() => {
    const here = box.current;
    if (heard.current !== here) {
      here?.addEventListener('focusin', arrive);
      here?.addEventListener('focusout', leave);
      heard.current = here;
      held.current = null;
    }
    if (!held.current || held.current.isConnected) return;
    held.current = null;
    if (here && !focusedNear(here) && !focusedOnPage(here)) pick(here)?.focus({ preventScroll: true });
  });
  return held;
}
