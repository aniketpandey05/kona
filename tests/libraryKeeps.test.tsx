import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Library } from '../app/src/Library';
import * as local from '../app/src/storage';
import { BRIDGE, fromThisPage, isEnvelope, type BridgeReply } from '../src/core/bridge';
import { createBackup, readBackup } from '../src/core/backup';
import { browserFolders, setScope } from '../src/core/folder';
import { addMark, createSpace, type Space } from '../src/core/spaces';
import script from '../src/entrypoints/bridge.content';
import { saveSpace, upsertMark } from '../src/core/store';
import type { Mark } from '../src/core/types';
import { browser } from './support/imports-mock';
import { fakeDirectory, type FakeDirectory } from './support/directory';
import { installIndexedDB, type FakeIndexedDB } from './support/idb';

/**
 * The library page with everything behind it that is really there: the real
 * content script, the real storage code on both sides, and the real folder
 * engine. Only the browser is pretended.
 *
 * Every part of this had tests and passed them while the whole did not work.
 * With the extension installed, a restored backup went to a store the library
 * never reads, and said it had worked; and a folder was kept in step with that
 * same empty store and said *last run 12:04*. Nothing in the suite put a
 * screen, a source and a store together, so nothing could see it.
 */
// WXT puts this on the page before the script runs.
vi.hoisted(() => Object.assign(globalThis, { defineContentScript: (script: unknown) => script }));
// Whole screens, with real waits in them, on a machine doing other things.
vi.setConfig({ testTimeout: 40_000 });

const PICTURE = 'data:image/webp;base64,UklGRg==';
const CHART = { src: 'https://example.org/c.png', index: 0, width: 10, height: 10, kept: true };

let database: FakeIndexedDB;
let host: HTMLElement;
let directory: FakeDirectory;
let sent: unknown[];
let opens: boolean | null;
const stops: Array<() => void> = [];

const mark = (id: string, words: string, more: Partial<Mark> = {}): Mark => ({
  id,
  site: 'web',
  pageId: 'https://example.org/a',
  pageTitle: 'How an amoeba moves',
  url: 'https://example.org/a',
  label: '',
  color: 'yellow',
  snapshot: words,
  quote: { exact: words, prefix: '', suffix: '', start: 0 },
  createdAt: 1000,
  updatedAt: 1000,
  ...more,
});

const inExtension = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
const extensionMarks = () => {
  const found: Mark[] = [];
  for (let at = 0; at < localStorage.length; at++) {
    const key = localStorage.key(at)!;
    if (key.startsWith('marks:')) found.push(...(inExtension(key) as Mark[]));
  }
  return found;
};
const extensionSpaces = () => (inExtension('spaces') ?? []) as Space[];

/** The extension as it ships, started the way the browser starts it. */
function theExtension() {
  const heard: Array<[string, EventListener]> = [];
  const real = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, 'addEventListener').mockImplementation(((
    kind: string,
    listener: EventListener,
    options?: AddEventListenerOptions,
  ) => {
    if (kind === 'message') heard.push([kind, listener]);
    real(kind, listener, options);
  }) as typeof window.addEventListener);
  (script as unknown as { main: () => void }).main();
  spy.mockRestore();
  stops.push(() => heard.forEach(([kind, listener]) => window.removeEventListener(kind, listener)));
}

/** Kona 1.7.0: the same requests it answered, and the same refusal for the rest. */
function anOldExtension(marks: Mark[], spaces: Space[] = []) {
  const listener = (event: MessageEvent) => {
    if (!fromThisPage(event) || !isEnvelope(event.data)) return;
    const { id, request } = event.data;
    const answer = (): BridgeReply => {
      switch (request.kind) {
        case 'hello':
          return { kind: 'hello', version: '1.7.0' };
        case 'marks':
          return { kind: 'marks', marks };
        case 'spaces':
          return { kind: 'spaces', spaces };
        case 'pens':
          return { kind: 'pens', pens: ['yellow', 'green'] };
        case 'image':
          return { kind: 'image', data: null };
        default:
          return { kind: 'error', message: `Unknown request: ${request.kind}` };
      }
    };
    window.postMessage({ source: BRIDGE, id, reply: answer() }, location.origin);
  };
  window.addEventListener('message', listener as EventListener);
  stops.push(() => window.removeEventListener('message', listener as EventListener));
}

const show = (route: string) => render(<Library route={route} />, host);
const text = () => host.textContent?.replace(/\s+/g, ' ') ?? '';
const see = (words: string | RegExp) =>
  vi.waitFor(() => expect(text()).toMatch(words), { timeout: 9000, interval: 10 });
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 9000, interval: 10 });
const button = (words: string) =>
  [...host.querySelectorAll('button')].find((each) => each.textContent?.trim() === words);
const press = async (words: string) => {
  const found = await vi.waitFor(() => {
    const each = button(words);
    expect(each, `a button saying ${words}`).toBeDefined();
    expect(each!.disabled).toBe(false);
    return each!;
  }, 9000);
  found.click();
};
const choice = (words: string) =>
  [...host.querySelectorAll('label')]
    .find((each) => each.textContent?.includes(words))!
    .querySelector('input')!;
const soon = (ms = 60) => new Promise((done) => setTimeout(done, ms));

/** Pressed, which is what opens the picker, and then a file picked in it. */
async function readIn(file: string) {
  await press('Read a backup in');
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File([file], 'kona.json')], configurable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
  database = installIndexedDB();
  directory = fakeDirectory();
  window.showDirectoryPicker = async () => directory.handle;
  sent = [];
  opens = true;
  Object.assign(globalThis, {
    browser: {
      ...browser,
      runtime: {
        ...browser.runtime,
        getManifest: () => ({ version: '1.8.0' }),
        sendMessage: async (message: unknown) => {
          sent.push(message);
          return opens === null ? null : { opened: opens };
        },
      },
    },
  });
  // What a browser does and this environment does not: see bridgeRoundTrip.
  window.postMessage = ((data: unknown, targetOrigin?: string) => {
    const event = new MessageEvent('message', {
      data: structuredClone(data),
      origin: targetOrigin && targetOrigin !== '*' ? targetOrigin : location.origin,
    });
    Object.defineProperty(event, 'source', { value: window, configurable: true });
    queueMicrotask(() => window.dispatchEvent(event));
  }) as typeof window.postMessage;
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(async () => {
  render(null, host);
  host.remove();
  await soon();
  stops.splice(0).forEach((stop) => stop());
  vi.restoreAllMocks();
});

const aSpace = (name: string, ids: string[]) => {
  let space = createSpace(name, undefined, 1000);
  for (const id of ids) space = addMark(space, id, null, 1000);
  return space;
};

/** Puts a library in the extension, as reading and marking would have. */
function kept(marks: Mark[], spaces: Space[] = []) {
  localStorage.setItem('marks:web:https://example.org/a', JSON.stringify(marks));
  if (spaces.length) localStorage.setItem('spaces', JSON.stringify(spaces));
}

describe('reading a backup in, with the extension installed', () => {
  it('puts it in the library that is on the screen', async () => {
    theExtension();
    show('#/settings');
    const file = createBackup(
      [
        mark('m1', 'An amoeba moves by extending a pseudopod', { note: 'how fast?' }),
        mark('m2', 'A chart', { image: CHART }),
      ],
      [aSpace('Amoebas', ['m1'])],
      [],
      { pens: ['yellow', '#14b8a6@45'], pictures: { m2: PICTURE } },
    );
    await readIn(file);
    await see(/Your library now holds 2 highlights and 1 space\./);

    show('#/');
    await see('An amoeba moves by extending a pseudopod');
    await see('how fast?');
    await eventually(() => expect(host.querySelector('img')?.getAttribute('src')).toBe(PICTURE));
    expect(extensionMarks().map((each) => each.id).sort()).toEqual(['m1', 'm2']);
    expect(extensionSpaces().map((each) => each.name)).toEqual(['Amoebas']);
    expect(inExtension('pens')).toContain('#14b8a6@45');
    // And not a word of it in the store this page keeps when it is alone.
    expect(database.rows('kona', 'marks')).toEqual([]);
  });

  it('says so when the file is not one of ours, and when part of it was not', async () => {
    theExtension();
    show('#/settings');
    await readIn('{"bookmarks":[]}');
    await see('That is not a Kona backup');
    await readIn(
      JSON.stringify({ app: 'kona', version: 2, marks: [mark('m1', 'The good one'), { id: 4 }, 'x'] }),
    );
    await see(/now holds 1 highlight and 0 spaces\. 2 entries in the file could not be read/);
  });

  it('brings back one that was deleted, for good', async () => {
    const file = createBackup([mark('m1', 'Deleted and wanted back')]);
    theExtension();
    // Deleted here, and the folder remembers it too.
    localStorage.setItem('gone', JSON.stringify([{ id: 'm1', at: Date.now() - 1000 }]));
    directory.text = JSON.stringify({
      app: 'kona',
      version: 2,
      exportedAt: 1,
      marks: [],
      deleted: [{ id: 'm1', at: Date.now() - 1000 }],
    });
    show('#/settings');
    await see('Choose a folder');
    await readIn(file);
    await see(/holds 1 highlight/);
    await press('Choose a folder');
    await see('What may MyDrive carry?');
    choice('Everything').click();
    await press('Start keeping it in step');
    await see(/last run .* 1 highlight, 0 spaces/);
    await press('Run it now');
    await soon(200);
    expect(extensionMarks().map((each) => each.id)).toEqual(['m1']);
    expect(readBackup(directory.text!).marks.map((each) => each.id)).toEqual(['m1']);
  });

  it('is refused in words by an older extension, and not done somewhere else', async () => {
    anOldExtension([mark('m1', 'Kept by the old one')]);
    show('#/settings');
    await see('Update the Kona extension to do this here.');
    await see('too old to read a backup in');
    expect(button('Read a backup in')!.disabled).toBe(true);
    await soon();
    expect(database.rows('kona', 'marks')).toEqual([]);
  });
});

describe('a folder, with the extension installed', () => {
  const library = () =>
    kept(
      [mark('m1', 'In the space'), mark('m2', 'In no space at all')],
      [aSpace('Amoebas', ['m1'])],
    );

  it('asks first, and then is not empty', async () => {
    library();
    theExtension();
    show('#/settings');
    await press('Choose a folder');
    await see('What may MyDrive carry?');
    await see('Everybody that folder is shared with can read what is in it');
    expect(button('Start keeping it in step')!.disabled).toBe(true);
    await soon(150);
    expect(directory.writes).toBe(0);

    choice('Only the spaces you tick').click();
    await see('Amoebas');
    choice('Amoebas').click();
    await press('Start keeping it in step');
    await see(/last run .* 1 highlight, 1 space/);
    const file = readBackup(directory.text!);
    expect(file.marks.map((each) => each.id)).toEqual(['m1']);
    expect(file.spaces.map((each) => each.name)).toEqual(['Amoebas']);
    expect(directory.text).not.toContain('In no space at all');
    await see('It carries Amoebas, and only the highlights in it.');
  });

  it('can be given more or less afterwards, and is as good as its word', async () => {
    library();
    theExtension();
    show('#/settings');
    await press('Choose a folder');
    await see('What may MyDrive carry?');
    choice('Everything').click();
    await press('Start keeping it in step');
    await see(/2 highlights, 1 space/);
    expect(directory.text).toContain('In no space at all');

    await press('Change what it carries');
    choice('Only the spaces you tick').click();
    await see('Carry this from now on');
    choice('Amoebas').click();
    await press('Carry this from now on');
    await see(/last run .* 1 highlight, 1 space/);
    expect(directory.text).not.toContain('In no space at all');
    expect(extensionMarks()).toHaveLength(2);
  });

  it('asks about one that was connected before it knew to', async () => {
    library();
    // Connected by 1.7: the folder is remembered and nobody was asked.
    await browserFolders.pick();
    theExtension();
    show('#/');
    await see('Say what MyDrive may carry. Nothing is written to it until you do.');
    await soon(200);
    expect(directory.writes).toBe(0);
    expect(directory.text).toBeNull();

    show('#/settings');
    await see('What may MyDrive carry?');
    choice('Everything').click();
    await press('Start keeping it in step');
    await see(/2 highlights, 1 space/);
    expect(await browserFolders.scope()).toEqual({ kind: 'everything' });
  });

  it('brings in what another machine put there', async () => {
    library();
    directory.text = createBackup([mark('m9', 'Marked on the laptop')]);
    await browserFolders.pick();
    await setScope({ kind: 'everything' });
    theExtension();
    show('#/');
    await see('Marked on the laptop');
    expect(extensionMarks().map((each) => each.id).sort()).toEqual(['m1', 'm2', 'm9']);
  });

  it('writes nothing over a file it could not read, and says so', async () => {
    library();
    const held = createBackup([mark('m9', 'The only copy')]);
    directory.text = held;
    await browserFolders.pick();
    await setScope({ kind: 'everything' });
    directory.failReading = 'NotReadableError';
    theExtension();
    show('#/');
    await see('The file in that folder could not be read, so nothing was written to it.');
    expect(directory.text).toBe(held);
    expect(directory.writes).toBe(0);
  });

  it('keeps saying when it last worked, and what went in, through one that did not', async () => {
    library();
    await browserFolders.pick();
    await setScope({ kind: 'everything' });
    theExtension();
    show('#/settings');
    await see(/last run .* 2 highlights, 1 space/);
    directory.failReading = 'NotReadableError';
    await press('Run it now');
    await see('could not be read, so nothing was written to it');
    expect(text()).toMatch(/last run .* 2 highlights, 1 space/);
    directory.failReading = null;
    await press('Run it now');
    await eventually(() => expect(text()).not.toContain('could not be read'));
  });

  it('asks for permission again when the browser has forgotten it', async () => {
    library();
    await browserFolders.pick();
    await setScope({ kind: 'everything' });
    directory.permission = 'prompt';
    theExtension();
    show('#/settings');
    await see('MyDrive needs permission again');
    expect(directory.writes).toBe(0);
    await press('Allow it again');
    await see(/last run .* 2 highlights, 1 space/);
    // And when it goes away in the middle, which is not a folder in trouble.
    directory.permission = 'prompt';
    directory.failFinding = 'NotAllowedError';
    await press('Run it now');
    await see('MyDrive needs permission again');
  });

  it('stops when told to, and leaves the file', async () => {
    library();
    theExtension();
    show('#/settings');
    await press('Choose a folder');
    await see('What may MyDrive carry?');
    await press('Stop using it');
    await see('You say what goes in it before anything does.');
    expect(directory.text).toBeNull();
    expect(await browserFolders.savedName()).toBeNull();
  });

  it('is left alone where the extension is too old, and says so', async () => {
    anOldExtension([mark('m1', 'Kept by the old one')]);
    const held = createBackup([mark('m9', 'From another machine')]);
    directory.text = held;
    await browserFolders.pick();
    await setScope({ kind: 'everything' });
    show('#/');
    await see('MyDrive is not being kept in step. Update the Kona extension.');
    show('#/settings');
    await see('Nothing is being written to MyDrive.');
    await soon(200);
    expect(directory.text).toBe(held);
    expect(database.rows('kona', 'marks')).toEqual([]);
  });
});

describe('what this page kept before the extension was here', () => {
  it('is said, and brought over only when asked', async () => {
    await local.importMarks([mark('p1', 'Kept on the page'), mark('m1', 'In both')]);
    expect(database.rows('kona', 'marks')).toHaveLength(2);
    kept([mark('m1', 'In both')]);
    theExtension();
    show('#/settings');
    await see('This page has 1 highlight of its own');
    expect(extensionMarks().map((each) => each.id)).toEqual(['m1']);
    await press('Bring them in');
    await see(/now holds 2 highlights/);
    expect(extensionMarks().map((each) => each.id).sort()).toEqual(['m1', 'p1']);
    await eventually(() => expect(text()).not.toContain('of its own'));
  });
});

describe('a space open on the screen while something changes it', () => {
  it('keeps what was filed into it meanwhile, and the note being typed', async () => {
    const space = aSpace('Amoebas', ['m1']);
    kept([mark('m1', 'Filed first')], [space]);
    theExtension();
    show(`#/spaces/${space.id}`);
    await see('Filed first');
    const note = host.querySelector('textarea')!;
    note.focus();
    note.dispatchEvent(new FocusEvent('focus'));
    note.value = 'Half a thought';
    note.dispatchEvent(new Event('input', { bubbles: true }));
    await soon();

    // Marked in the next window, and filed here because this space is active.
    await upsertMark(mark('m2', 'Filed while typing', { createdAt: 2000 }));
    await saveSpace(addMark(space, 'm2'));
    await see('Filed while typing');
    expect(host.querySelector('textarea')!.value).toBe('Half a thought');

    note.dispatchEvent(new FocusEvent('blur'));
    await eventually(() => expect(extensionSpaces()[0]!.note).toBe('Half a thought'));
    expect(extensionSpaces()[0]!.markIds).toEqual(['m1', 'm2']);
  });

  it('is edited as it is stored, not as it was drawn', async () => {
    const space = aSpace('Amoebas', ['m1']);
    kept([mark('m1', 'Filed first'), mark('m2', 'Filed since')], [space]);
    theExtension();
    show(`#/spaces/${space.id}`);
    await see('Filed first');
    // Written without the page hearing of it, which is the moment between the
    // two that a click can fall in.
    localStorage.setItem('spaces', JSON.stringify([addMark(space, 'm2')]));
    const label = host.querySelector<HTMLInputElement>('.sp-label-add')!;
    label.value = 'biology';
    label.dispatchEvent(new Event('input', { bubbles: true }));
    await soon();
    label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await eventually(() => expect(extensionSpaces()[0]!.labels).toEqual(['biology']));
    expect(extensionSpaces()[0]!.markIds).toEqual(['m1', 'm2']);
  });
});

describe('going to a highlight from the library', () => {
  const link = () => host.querySelector<HTMLAnchorElement>('a.kona-passage-text')!;
  /** Whether Kona took the click, or left it to the browser. */
  const taken = (init: MouseEventInit = {}) => {
    let took = false;
    const last = (event: Event) => {
      took = event.defaultPrevented;
      // And then not followed, because this environment would really go.
      event.preventDefault();
    };
    document.addEventListener('click', last, { once: true });
    link().dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }),
    );
    return took;
  };

  it('asks the extension, which can land in a chat', async () => {
    kept([mark('m1', 'Land here')]);
    theExtension();
    show('#/');
    await see('Land here');
    expect(link().href).toContain('https://example.org/a#:~:text=Land%20here');
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    expect(taken()).toBe(true);
    await eventually(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ type: 'open-mark', mark: { id: 'm1' } });
    await soon();
    expect(opened).not.toHaveBeenCalled();
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }])(
    'leaves the link to the browser when asked to with %o',
    async (how) => {
      kept([mark('m1', 'Land here')]);
      theExtension();
      show('#/');
      await see('Land here');
      vi.spyOn(window, 'open').mockReturnValue(null);
      expect(taken(how)).toBe(false);
      await soon();
      expect(sent).toEqual([]);
    },
  );

  it.each([false, null])('opens the link itself when that did not work (%s)', async (answer) => {
    opens = answer;
    kept([mark('m1', 'Land here')]);
    theExtension();
    show('#/');
    await see('Land here');
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const { href } = link();
    taken();
    await eventually(() => expect(opened).toHaveBeenCalledWith(href, '_blank', 'noopener'));
  });

  it('is an ordinary link with an older extension', async () => {
    anOldExtension([mark('m1', 'Land here')]);
    show('#/');
    await see('Land here');
    vi.spyOn(window, 'open').mockReturnValue(null);
    expect(taken()).toBe(false);
  });
});

describe('where it says the library lives', () => {
  it('names the extension, and when the last backup was', async () => {
    kept([mark('m1', 'Something kept')]);
    theExtension();
    show('#/');
    await see('These are kept by the Kona extension in this browser. Removing it deletes them.');
    await see('There is no record of a backup being downloaded here.');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    show('#/settings');
    await press('Download a backup');
    await see('The backup holds 1 highlight, 0 spaces, 4 pens and 0 pictures.');
    show('#/');
    await see('The last backup was downloaded on');
  });

  it('says nothing under an empty list', async () => {
    theExtension();
    show('#/');
    await see('Nothing kept yet. Highlight something and it lands here.');
    expect(host.querySelector('.lib-lives')).toBeNull();
  });

  it('says where the rest may be when there is no extension here', async () => {
    show('#/');
    await see('Highlights made with the Kona extension are in the browser where it is installed');
  });
});

describe('the library with no extension', () => {
  it('reads a backup in, pictures and all, and shows it', async () => {
    show('#/settings');
    await readIn(
      createBackup(
        [mark('d1', 'On the phone', { image: CHART })],
        [aSpace('Amoebas', ['d1'])],
        [],
        { pictures: { d1: PICTURE } },
      ),
    );
    await see(/now holds 1 highlight and 1 space/);
    show('#/');
    await see('On the phone');
    await eventually(() => expect(host.querySelector('img')?.getAttribute('src')).toBe(PICTURE));
    expect(database.rows('kona', 'marks')).toHaveLength(1);
    expect(extensionMarks()).toEqual([]);
  });
});
