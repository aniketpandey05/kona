import {
  BRIDGE,
  fromThisPage,
  isChanged,
  isReply,
  type BridgeCan,
  type BridgeReply,
  type BridgeRequest,
} from '../../src/core/bridge';
import type { Restored } from '../../src/core/backup';
import type { Gone } from '../../src/core/gone';
import { readMarks } from '../../src/core/markShape';
import type { Space } from '../../src/core/spaces';
import type { Mark, PenId, SiteId } from '../../src/core/types';

/**
 * The page's half of the bridge (3c, 3i).
 *
 * The web app is where your highlights live, and on Free there is no sync, so
 * on the machine where the extension is installed, this is how the library
 * sees what was marked. It is the price of there being one library instead of
 * two that can come to disagree.
 *
 * Nothing here assumes the extension is present. Most people opening the web
 * app will not have it, and the only honest answer then is that there is
 * nothing on this machine to read.
 */

/**
 * How long to wait for the extension to answer `hello`.
 *
 * Only the first call waits this out. If the extension is there the content
 * script is already listening before the page's own scripts run, so the reply
 * is immediate; this is the budget for deciding it is *not* there, and a
 * person staring at a library waiting to find out is the thing being bought.
 */
const HELLO_MS = 300;

/**
 * And how long where it has answered on this machine before.
 *
 * A browser that has just started can be slower than that, and the cost of
 * giving up early is not a wait, it is the page opening its own empty store
 * and looking as though everything had gone.
 */
const HELLO_AGAIN_MS = 2000;
const MET = 'kona:met-extension';

/** Most things are a small answer to a small question. */
const PROMPT_MS = 4000;
/** A whole library, or the bytes of a picture. */
const LARGE_MS = 30_000;
/** A whole library being written, page by page. */
const WRITING_MS = 120_000;

/**
 * What to say where the extension here is older than the page.
 *
 * The page deploys the day it lands and the extension waits on a store review,
 * so this is an ordinary state of affairs for a week at a time and not a
 * fault. What it must never be is a thing done to the page's own store
 * instead, with nothing said.
 */
export const UPDATE_KONA = 'Update the Kona extension to do this here.';

let nextId = 0;

function ask(request: BridgeRequest, timeoutMs: number): Promise<BridgeReply> {
  return new Promise((resolve, reject) => {
    const id = `${Date.now().toString(36)}-${nextId++}`;
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('The extension did not answer'));
    }, timeoutMs);

    function onMessage(event: MessageEvent) {
      // The same refusals the other side makes, from the same function.
      if (!fromThisPage(event)) return;
      // An id the page never issued, or one already answered, is dropped.
      if (!isReply(event.data) || event.data.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(event.data.reply);
    }

    window.addEventListener('message', onMessage);
    window.postMessage({ source: BRIDGE, id, request }, location.origin);
  });
}

async function expect<K extends BridgeReply['kind']>(
  request: BridgeRequest,
  kind: K,
  timeoutMs = PROMPT_MS,
): Promise<Extract<BridgeReply, { kind: K }>> {
  const reply = await ask(request, timeoutMs);
  if (reply.kind === 'error') {
    // An older extension has no other way of saying it has never heard of it.
    if (/^Unknown request/.test(reply.message)) throw new Error(UPDATE_KONA);
    // `String(error)` is what comes back, and the first word of it is for a log.
    throw new Error(reply.message.replace(/^(?:\w*Error: )+/, ''));
  }
  if (reply.kind !== kind) throw new Error(`Expected ${kind}, got ${reply.kind}`);
  return reply as Extract<BridgeReply, { kind: K }>;
}

export interface Met {
  version: string;
  /** What it can do. Empty for any extension from before it said. */
  can: ReadonlySet<BridgeCan>;
}

/**
 * Is the extension installed on this machine, and listening?
 *
 * Answers null rather than throwing, because "no extension here" is the
 * ordinary case and not a failure: it is what everyone opening the web app on
 * their phone, or on a machine they have never installed Kona on, will get.
 */
export async function meetExtension(): Promise<Met | null> {
  const before = remembered(MET) !== null;
  try {
    const { version, can } = await expect(
      { kind: 'hello' },
      'hello',
      before ? HELLO_AGAIN_MS : HELLO_MS,
    );
    if (!before) remember(MET, version);
    return { version, can: new Set(Array.isArray(can) ? can : []) };
  } catch {
    // Waited for once and not for ever: it may have been taken out.
    if (before) remember(MET, null);
    return null;
  }
}

function remembered(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function remember(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not remembering costs a shorter wait next time and nothing else.
  }
}

export async function extensionPresent(): Promise<boolean> {
  return (await meetExtension()) !== null;
}

export async function bridgeVersion(): Promise<string | null> {
  return (await meetExtension())?.version ?? null;
}

export async function loadExtensionMarks(): Promise<Mark[]> {
  // Read field by field here too. One bad highlight, taken in by an extension
  // from before it looked, used to stop the library opening for good.
  return readMarks((await expect({ kind: 'marks' }, 'marks', LARGE_MS)).marks);
}

export async function saveExtensionMark(mark: Mark): Promise<void> {
  await expect({ kind: 'saveMark', mark }, 'ok');
}

export async function removeExtensionMark(site: SiteId, page: string, id: string): Promise<void> {
  await expect({ kind: 'removeMark', site, page, id }, 'ok');
}

export async function loadExtensionSpaces(): Promise<Space[]> {
  return (await expect({ kind: 'spaces' }, 'spaces', LARGE_MS)).spaces;
}

export async function saveExtensionSpace(space: Space): Promise<void> {
  await expect({ kind: 'saveSpace', space }, 'ok');
}

export async function removeExtensionSpace(id: string): Promise<void> {
  await expect({ kind: 'removeSpace', id }, 'ok');
}

/**
 * The pens in the case on this machine.
 *
 * The extension's palette, because the bar in the page reads that one: a Pens
 * screen editing a second list would show you pens you could not mark with.
 */
export async function loadExtensionPens(): Promise<PenId[]> {
  return (await expect({ kind: 'pens' }, 'pens')).pens;
}

export async function saveExtensionPens(pens: readonly PenId[]): Promise<void> {
  await expect({ kind: 'savePens', pens: [...pens] }, 'ok');
}

/** The bytes of one kept picture, or null where the site would not let Kona copy it (18). */
export async function loadExtensionImage(markId: string): Promise<string | null> {
  return (await expect({ kind: 'image', markId }, 'image', LARGE_MS)).data;
}

// ---- what an extension has to say it can do first (`BRIDGE_CAN`) ----

export async function loadExtensionGone(): Promise<Gone[]> {
  return (await expect({ kind: 'gone' }, 'gone')).gone;
}

export async function removeExtensionMarkById(id: string, at: number): Promise<void> {
  await expect({ kind: 'removeById', id, at }, 'ok', LARGE_MS);
}

export async function dropExtensionSpace(id: string, at: number): Promise<void> {
  await expect({ kind: 'dropSpace', id, at }, 'ok', LARGE_MS);
}

export async function takeExtensionMarks(marks: readonly Mark[]): Promise<void> {
  await expect({ kind: 'takeMarks', marks: [...marks] }, 'ok', WRITING_MS);
}

export async function takeExtensionSpace(space: Space): Promise<void> {
  await expect({ kind: 'takeSpace', space }, 'ok', LARGE_MS);
}

export async function importIntoExtension(
  backup: Pick<Restored, 'marks' | 'spaces' | 'pens'>,
): Promise<Extract<BridgeReply, { kind: 'imported' }>> {
  const { marks, spaces, pens } = backup;
  return expect({ kind: 'importBackup', marks, spaces, pens }, 'imported', WRITING_MS);
}

/** One at a time, because a hundred of them at once is tens of megabytes. */
export async function saveExtensionPicture(markId: string, data: string): Promise<void> {
  await expect({ kind: 'savePicture', markId, data }, 'ok', LARGE_MS);
}

/** Lands on the words, in the tab that has the page open or a new one. */
export async function openInExtension(mark: Mark): Promise<void> {
  await expect({ kind: 'open', mark }, 'ok');
}

/**
 * Something changed in the extension's storage: another tab, or the panel on
 * an article being read in the next window. What changed is not sent, only
 * that something did, so the page reads again rather than trying to apply a
 * diff it did not make.
 */
export function watchExtension(onChange: () => void): () => void {
  const onMessage = (event: MessageEvent) => {
    if (!fromThisPage(event)) return;
    if (isChanged(event.data)) onChange();
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}
