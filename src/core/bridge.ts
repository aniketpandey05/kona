import type { Gone } from './gone';
import type { Mark, PenId, SiteId } from './types';
import type { Space } from './spaces';

/**
 * The bridge between Kona's web app and the extension's storage.
 *
 * A free user has no sync, so the library on the web has to read what the
 * extension saved on the same machine. A web page cannot reach into an
 * extension's storage and an extension cannot hand it over from the outside;
 * what it *can* do is run a content script inside Kona's own page, where it
 * has both the extension's storage and the page's `window`. The two then talk
 * by `postMessage`. See 3c for why this is worth building, and 3i for the
 * rules it runs under.
 *
 * `externally_connectable` is the tidier mechanism and is Chrome's alone.
 * Firefox has never implemented it, and Kona ships on Firefox and Safari.
 *
 * This file is the protocol and nothing else, so that the page side and the
 * extension side cannot come to disagree about it, they import the same
 * names or they do not compile.
 */

/** Marks every message as ours, so the page's own traffic is left alone. */
export const BRIDGE = 'kona-bridge' as const;

/**
 * Where Kona's web app lives.
 *
 * Changed here and only here: the manifest's content-script match, the Library
 * button in the panel and the popup, and the page client all read this. A
 * placeholder copied into three files is how a domain gets missed at launch.
 *
 * **It is a base, not a bare origin.** GitHub Pages serves a project from a
 * subpath, so this carries `/kona` and the match pattern becomes
 * `https://aniketpandey05.github.io/kona/*`, which is also what scopes the
 * bridge to Kona rather than to every project published under that account.
 * A custom domain later is one line, and nothing else moves.
 */
export const KONA_ORIGINS = ['https://aniketpandey05.github.io/kona'] as const;

/** The dev server the web app runs on, allowed only in a development build. */
export const KONA_DEV_ORIGINS = ['http://localhost:5179'] as const;

/** Manifest `matches` patterns for the origins the bridge is allowed on. */
export function bridgeMatches(includeDev: boolean): string[] {
  const origins = includeDev ? [...KONA_ORIGINS, ...KONA_DEV_ORIGINS] : [...KONA_ORIGINS];
  return origins.map((origin) => `${origin}/*`);
}

/**
 * Where the web app is served.
 *
 * 3c: the library leaves the extension entirely. The extension's library page
 * was already just a browser tab at a `chrome-extension://` address, and the
 * web app is a browser tab at an ordinary one, to the person using it there
 * is no difference at all, same gesture, same place. So moving it costs
 * nothing anybody can perceive and removes a whole second implementation.
 *
 * The app builds under the landing page and is served at `/app/`.
 */
export function konaAppUrl(path = '', dev = false): string {
  const origin = dev ? KONA_DEV_ORIGINS[0] : KONA_ORIGINS[0];
  return `${origin}/app/${path}`;
}

/**
 * What an extension says it can do, beyond reading and writing the library.
 *
 * Said rather than worked out from the version number, because the page
 * deploys the day it lands and the extension waits on a store review: a new
 * page has to know that an old extension cannot do a thing *before* it offers
 * to, and what it must never do is quietly do it to the page's own store
 * instead. An extension from before this says nothing, which means none.
 *
 * - `restore`: reading a backup in, pictures included.
 * - `sync`: everything a folder pass needs, the record of deletions with it.
 * - `open`: going to a highlight and landing on the words.
 */
export const BRIDGE_CAN = ['restore', 'sync', 'open', 'dropSpace'] as const;
export type BridgeCan = (typeof BRIDGE_CAN)[number];

/** What a batch did here. */
export interface TookIn {
  added: number;
  updated: number;
}

export type BridgeRequest =
  /** Is the extension here at all, which version, and what it can do. */
  | { kind: 'hello' }
  | { kind: 'marks' }
  | { kind: 'saveMark'; mark: Mark }
  | { kind: 'removeMark'; site: SiteId; page: string; id: string }
  | { kind: 'spaces' }
  | { kind: 'saveSpace'; space: Space }
  | { kind: 'removeSpace'; id: string }
  // The pens are per device (12, rule 7), and on a machine where the extension
  // is installed the extension's palette *is* the device's: the bar in the page
  // and the Pens screen in the library have to be editing one list.
  | { kind: 'pens' }
  | { kind: 'savePens'; pens: PenId[] }
  /**
   * The bytes of a kept picture (18), one highlight at a time.
   *
   * One at a time because a library of two hundred highlights holding a
   * hundred pictures would be megabytes crossing the bridge on every read,
   * for rows nobody has scrolled to.
   */
  | { kind: 'image'; markId: string }
  /** What was deleted on this device, and when (gone.ts). */
  | { kind: 'gone' }
  /** A deletion made somewhere else, at the time it was made there. */
  | { kind: 'removeById'; id: string; at: number }
  /** A space deleted on another of your machines, at the time it was. */
  | { kind: 'dropSpace'; id: string; at: number }
  /**
   * Copies out of a synced folder. Unlike `saveMark` and `saveSpace` these
   * never win over a later change that is already here.
   */
  | { kind: 'takeMarks'; marks: Mark[] }
  | { kind: 'takeSpace'; space: Space }
  /** A backup somebody asked to have read in. Its pictures follow, one each. */
  | { kind: 'importBackup'; marks: Mark[]; spaces: Space[]; pens: PenId[] }
  | { kind: 'savePicture'; markId: string; data: string }
  /** Go to the page this was marked on, and land on the words. */
  | { kind: 'open'; mark: Mark };

export type BridgeReply =
  | { kind: 'hello'; version: string; can?: readonly BridgeCan[] }
  | { kind: 'marks'; marks: Mark[] }
  | { kind: 'spaces'; spaces: Space[] }
  | { kind: 'pens'; pens: PenId[] }
  | { kind: 'image'; data: string | null }
  | { kind: 'gone'; gone: Gone[] }
  | { kind: 'imported'; marks: TookIn; spaces: TookIn; pens: number }
  | { kind: 'ok' }
  | { kind: 'error'; message: string };

/** What the page sends. The id comes back on the reply and nowhere else. */
export interface BridgeEnvelope {
  source: typeof BRIDGE;
  id: string;
  request: BridgeRequest;
}

/** What the extension sends back, or pushes when storage changed under it. */
export type BridgeMessage =
  | { source: typeof BRIDGE; id: string; reply: BridgeReply }
  | { source: typeof BRIDGE; changed: true };

/**
 * Did this message come from the page itself?
 *
 * Both halves ask this, in the same words, because it is the check that
 * decides whether the library is private (3i) and two copies of it could come
 * to differ.
 *
 * The two halves of it catch different things, which is why neither is enough:
 *
 * - `origin` catches a *cross-origin* sender. Somebody else's page framing
 *   Kona and posting in arrives carrying their origin, not ours.
 * - `source` catches a *same-origin* one, which origin cannot see at all.
 *   Measured: a parent posting into a framed Kona page delivers an event whose
 *   `origin` is Kona's own, identical to `location.origin`, and whose
 *   `source` is the parent rather than the framed window. Only the source
 *   tells those apart.
 *
 * The content script is also top-level only, so a framed Kona has no bridge in
 * it to talk to. That is the belt; this is the braces.
 */
export function fromThisPage(
  event: Pick<MessageEvent, 'source' | 'origin'>,
  self: Window = window,
): boolean {
  return event.source === self && event.origin === self.location.origin;
}

/**
 * Is this something the bridge should even look at?
 *
 * Deliberately strict and deliberately boring. Everything that arrives on a
 * `window` message listener is somebody else's data until it has been through
 * here, including things shaped exactly like ours.
 */
export function isEnvelope(data: unknown): data is BridgeEnvelope {
  if (typeof data !== 'object' || data === null) return false;
  const value = data as Partial<BridgeEnvelope>;
  return (
    value.source === BRIDGE &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.request === 'object' &&
    value.request !== null &&
    typeof (value.request as BridgeRequest).kind === 'string'
  );
}

export function isReply(
  data: unknown,
): data is { source: typeof BRIDGE; id: string; reply: BridgeReply } {
  if (typeof data !== 'object' || data === null) return false;
  const value = data as { source?: unknown; id?: unknown; reply?: unknown };
  return (
    value.source === BRIDGE &&
    typeof value.id === 'string' &&
    typeof value.reply === 'object' &&
    value.reply !== null
  );
}

export function isChanged(data: unknown): data is { source: typeof BRIDGE; changed: true } {
  if (typeof data !== 'object' || data === null) return false;
  const value = data as { source?: unknown; changed?: unknown };
  return value.source === BRIDGE && value.changed === true;
}
