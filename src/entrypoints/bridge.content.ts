import {
  BRIDGE,
  BRIDGE_CAN,
  bridgeMatches,
  fromThisPage,
  isEnvelope,
  type BridgeReply,
  type BridgeRequest,
} from '../core/bridge';
import { storage } from '#imports';
import { imageKey } from '../core/image';
import { isPen, readMark, readMarks } from '../core/markShape';
import type { RuntimeMessage } from '../core/messages';
import { loadPalette, savePalette } from '../core/palette';
import { ownSpace } from '../core/spaceShare';
import {
  importMarks,
  importSpaces,
  loadAllMarks,
  loadGone,
  loadSpaces,
  removeMark,
  removeSpace,
  savePicture,
  saveSpace,
  syncStore,
  upsertMark,
  watchAllMarks,
  watchSpaces,
} from '../core/store';
import type { Mark } from '../core/types';
import type { Space } from '../core/spaces';

/**
 * The extension's half of the bridge (3c, 3i).
 *
 * It runs only inside Kona's own page, where it can see both the extension's
 * storage and the page's `window`, and it hands the one to the other. That is
 * the whole job. It holds no logic about what a highlight is, if it ever
 * needs to, something has been put on the wrong side of this line.
 *
 * What it does do is look at what it is handed. A highlight with a number
 * where its tags should be, stored as it came, used to stop the library
 * opening for good, so everything that arrives is read field by field on the
 * way in (`markShape.ts`, `spaceShare.ts`) and refused when it is not one.
 *
 * `all_frames` is left off on purpose, so this is the top-level document or
 * nothing. A page that frames Kona gets no bridge inside the frame.
 */
export default defineContentScript({
  matches: bridgeMatches(import.meta.env.DEV),
  allFrames: false,
  runAt: 'document_start',
  main() {
    const reply = (id: string, body: BridgeReply) => {
      // Addressed, never '*'. A wildcard would hand the library to whatever
      // happened to be listening, and is one character shorter to write.
      window.postMessage({ source: BRIDGE, id, reply: body }, location.origin);
    };

    window.addEventListener('message', (event) => {
      // The refusals, in the order they are cheapest to make (3i). Shared with
      // the page side rather than written twice: two copies of a security
      // check are two chances for one of them to be relaxed alone.
      if (!fromThisPage(event)) return;
      if (!isEnvelope(event.data)) return;

      const { id, request } = event.data;
      void handle(request)
        .then((body) => reply(id, body))
        // The page is waiting on an id; a thrown error would leave it waiting
        // for good. It gets told instead.
        .catch((error: unknown) => reply(id, { kind: 'error', message: String(error) }));
    });

    // Storage changed under the page: another tab, or the panel on an
    // article the user is reading in the next window. The page is told that
    // something moved and reads again; sending the change itself would mean
    // this file knowing what a change means.
    //
    // Spaces as well as highlights. A highlight is stored first and filed into
    // the active space a moment after, so a page told only about the first was
    // always one behind on the second. And said once for a burst of them: a
    // backup being read in writes every page it touches, and each time this is
    // said the library reads all of it again.
    let saying: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      saying ??= setTimeout(() => {
        saying = undefined;
        window.postMessage({ source: BRIDGE, changed: true }, location.origin);
      }, TOGETHER_MS);
    };
    watchAllMarks(changed);
    watchSpaces(changed);
  },
});

/** Short enough to feel like now, long enough to cover one highlight's writes. */
const TOGETHER_MS = 50;

/** What was handed over, or a refusal in words the page can show. */
function aMark(value: unknown): Mark {
  const mark = readMark(value);
  if (!mark) throw new Error('That is not a highlight.');
  return mark;
}
function aSpace(value: unknown): Space {
  const space = ownSpace(value);
  if (!space) throw new Error('That is not a space.');
  return space;
}
function aWord(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new Error('That does not name anything.');
  return value;
}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

async function handle(request: BridgeRequest): Promise<BridgeReply> {
  switch (request.kind) {
    case 'hello':
      return { kind: 'hello', version: browser.runtime.getManifest().version, can: BRIDGE_CAN };
    case 'marks':
      return { kind: 'marks', marks: await loadAllMarks() };
    case 'saveMark':
      await upsertMark(aMark(request.mark));
      return { kind: 'ok' };
    case 'removeMark':
      await removeMark(request.site, request.page, aWord(request.id));
      return { kind: 'ok' };
    case 'spaces':
      return { kind: 'spaces', spaces: await loadSpaces() };
    case 'saveSpace':
      await saveSpace(aSpace(request.space));
      return { kind: 'ok' };
    case 'removeSpace':
      await removeSpace(request.id);
      return { kind: 'ok' };
    case 'pens':
      return { kind: 'pens', pens: await loadPalette() };
    case 'savePens':
      await savePalette(list(request.pens).filter(isPen));
      return { kind: 'ok' };
    case 'image':
      return { kind: 'image', data: (await storage.getItem<string>(imageKey(request.markId))) ?? null };
    case 'gone':
      return { kind: 'gone', gone: await loadGone() };
    case 'removeById': {
      const at = Number(request.at);
      if (!Number.isFinite(at)) throw new Error('A deletion needs a time.');
      await syncStore.removeMark(aWord(request.id), at);
      return { kind: 'ok' };
    }
    case 'dropSpace': {
      const at = Number(request.at);
      if (!Number.isFinite(at)) throw new Error('A deletion needs a time.');
      await removeSpace(aWord(request.id), at);
      return { kind: 'ok' };
    }
    case 'takeMarks':
      await syncStore.saveMarks?.(readMarks(request.marks));
      return { kind: 'ok' };
    case 'takeSpace':
      await syncStore.saveSpace(aSpace(request.space));
      return { kind: 'ok' };
    case 'importBackup': {
      const marks = await importMarks(readMarks(request.marks));
      const spaces = await importSpaces(
        list(request.spaces)
          .map(ownSpace)
          .filter((space): space is Space => space !== null),
      );
      // Added to the case and never swapped for it: what is in it now is what
      // this person is marking with.
      const have = await loadPalette();
      const more = list(request.pens)
        .filter(isPen)
        .filter((pen) => !have.includes(pen));
      if (more.length > 0) await savePalette([...have, ...more]);
      return { kind: 'imported', marks, spaces, pens: more.length };
    }
    case 'savePicture':
      await savePicture(aWord(request.markId), request.data);
      return { kind: 'ok' };
    case 'open': {
      const message: RuntimeMessage = { type: 'open-mark', mark: aMark(request.mark) };
      const answer = (await browser.runtime.sendMessage(message)) as { opened?: boolean } | null;
      // Only the background can open a tab and leave word for it, and it says
      // whether it did. Anything short of that is told to the page, which has
      // an ordinary link to the same place to fall back on.
      if (answer?.opened !== true) throw new Error('That page could not be opened.');
      return { kind: 'ok' };
    }
    default:
      // A newer page talking to an older extension. Saying so is better than
      // silence, which is indistinguishable from the extension not being here.
      return { kind: 'error', message: `Unknown request: ${(request as { kind: string }).kind}` };
  }
}
