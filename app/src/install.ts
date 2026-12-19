/**
 * Holding on to the browser's install offer (24).
 *
 * Chrome fires `beforeinstallprompt` **once, early, at the page**, and left
 * alone it shows its own prompt whenever it feels like it. Holding the event
 * and firing it later from a control of your own is the documented trick, and
 * the whole of what makes *Install Kona* possible in the account menu.
 *
 * It is caught here, at the module, rather than inside the menu, and that is
 * the point of the file: the menu mounts when somebody opens it, which is long
 * after the event has been and gone. A listener that starts then never hears
 * anything, so the offer would never appear. Caught at import, it is waiting
 * whenever the menu asks.
 *
 * Safari fires nothing and has no API, so there it is told rather than
 * offered, which is the menu's business and not this file's.
 */
type InstallEvent = Event & { prompt(): Promise<void> };

let held: InstallEvent | null = null;
const waiting = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    held = event as InstallEvent;
    waiting.forEach((tell) => tell());
  });
  // Installed, by this offer or by the browser's own menu: there is nothing
  // left to offer, and an offer that outlived the thing is worse than none.
  window.addEventListener('appinstalled', () => {
    held = null;
    waiting.forEach((tell) => tell());
  });
}

/** Whether the browser has said Kona can be installed, and not since been. */
export function canInstall(): boolean {
  return held !== null;
}

/** Fire the held prompt. Does nothing where there is none, which is most places. */
export async function install(): Promise<void> {
  const offer = held;
  if (!offer) return;
  await offer.prompt();
}

/** Told when the answer to `canInstall` changes. */
export function watchInstall(onChange: () => void): () => void {
  waiting.add(onChange);
  return () => waiting.delete(onChange);
}

/** Already in its own window: Chrome and Edge say so one way, Safari another. */
export function inOwnWindow(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

/** Safari, which fires no event and has to be told how instead. */
export function isApple(): boolean {
  return typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/**
 * Asking the browser to hold on to what this page has kept.
 *
 * Without it, storage belongs to the browser, which may clear it when the disk
 * is full, and Safari does after a week of not being opened. Asked only where
 * there is something to lose, and only where the asking is silent: in the
 * installed app, and on anything Apple makes. Firefox puts a question on the
 * screen, and on a tab somebody opened to look at their highlights that would
 * be a question about nothing they did.
 */
export async function holdOn(): Promise<void> {
  const held = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!held?.persist) return;
  // By the maker of the engine, since a tablet says it is a Mac.
  if (!inOwnWindow() && !/^apple/i.test(navigator.vendor ?? '')) return;
  try {
    if (!(await held.persisted())) await held.persist();
  } catch {
    // Not allowed to ask here. Nothing is any worse than it was.
  }
}
