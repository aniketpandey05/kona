import { describe, expect, it, vi } from 'vitest';

/**
 * Safari does not ship the same extension APIs everywhere. There is no
 * right-click on an iPhone, so there is no `contextMenus` at all, and no
 * windows to bring forward either. The background script has to come up and
 * keep working without them, which is the one thing that cannot be tried from
 * a desktop, so it is tried here instead, against a browser missing both.
 */

const TAB_ID = 7;

interface Hook {
  addListener: (listener: (...args: never[]) => unknown) => void;
  emit: (...args: unknown[]) => void;
}

function hook(): Hook {
  const listeners: ((...args: unknown[]) => unknown)[] = [];
  return {
    addListener: (listener) => void listeners.push(listener as (...args: unknown[]) => unknown),
    emit: (...args) => listeners.forEach((listener) => void listener(...args)),
  };
}

interface Script {
  id: string;
  matches: string[];
  excludeMatches?: string[];
}

interface MenuItem {
  id: string;
  documentUrlPatterns: string[];
  contexts?: string[];
}

interface FakeSafari {
  api: Record<string, unknown>;
  /** Content scripts registered for the sites the user allowed. */
  scripts: Script[];
  /** Right-click items, where the platform has them. */
  menuItems: MenuItem[];
  /** Scripts started straight away on the tab in front. */
  started: string[];
  /** Where a pending jump is left for a tab to collect. */
  notes: Record<string, unknown>;
  allowSite: () => void;
  /** Resolves with what the background answered, the way sendMessage does. */
  send: (message: unknown, tabId: number) => Promise<unknown>;
  /** Addresses of tabs opened. */
  opened: string[];
  /** Everything the browser allows: a test can change it and say so. */
  origins: string[];
  /** Uses the right-click item, the way the browser would. */
  rightClick: (info: {
    menuItemId: string;
    selectionText?: string;
    srcUrl?: string;
    pageUrl?: string;
  }) => void;
}

const OWN_LIBRARY = 'https://aniketpandey05.github.io/kona/*';

function fakeSafari(
  has: { menus: boolean; windows: boolean },
  {
    front = 'https://example.com/post',
    // One built-in chat site, and one the user switched on themselves.
    origins = ['https://*.claude.ai/*', 'https://example.com/*'],
  } = {},
): FakeSafari {
  const scripts: Script[] = [];
  const menuItems: MenuItem[] = [];
  const started: string[] = [];
  const notes: Record<string, unknown> = {};
  const opened: string[] = [];
  let listening = false;
  const permissionAdded = hook();
  const messages = hook();

  const api: Record<string, unknown> = {
    runtime: {
      onInstalled: hook(),
      onStartup: hook(),
      onMessage: messages,
      getURL: (path: string) => `safari-web-extension://kona${path}`,
    },
    permissions: {
      onAdded: permissionAdded,
      onRemoved: hook(),
      // As Chrome does it: the address of a content script in the manifest is
      // reported as allowed, beside the sites somebody allowed.
      getAll: async () => ({ origins: [...origins, OWN_LIBRARY] }),
    },
    scripting: {
      getRegisteredContentScripts: async () => scripts.slice(),
      // As Chrome does it: a script that is already there is an error.
      registerContentScripts: async (added: Script[]) => {
        for (const each of added) {
          if (scripts.some((had) => had.id === each.id)) throw new Error(`Duplicate script ID '${each.id}'`);
          scripts.push(each);
        }
      },
      updateContentScripts: async (changed: Script[]) => {
        for (const each of changed) Object.assign(scripts.find((had) => had.id === each.id)!, each);
      },
      unregisterContentScripts: async ({ ids }: { ids: string[] }) => {
        for (const id of ids) scripts.splice(scripts.findIndex((had) => had.id === id), 1);
      },
      executeScript: async (options: { files: string[] }) => {
        started.push(...options.files);
        listening = true;
      },
    },
    tabs: {
      query: async () => [{ id: TAB_ID, url: front, windowId: 3 }],
      create: async ({ url }: { url: string }) => {
        opened.push(url);
        return { id: 9 };
      },
      update: async () => {},
      // Nobody listening is an error, until something has been started there.
      sendMessage: async (_id: number, message: { type: string }) => {
        if (!listening) throw new Error('Could not establish connection');
        return message.type === 'are-you-there' ? { handled: true } : undefined;
      },
    },
    storage: {
      session: {
        get: async (key: string) => ({ [key]: notes[key] }),
        set: async (entries: Record<string, unknown>) => void Object.assign(notes, entries),
        remove: async (key: string) => void delete notes[key],
      },
    },
  };

  if (has.menus) {
    api.contextMenus = {
      onClicked: hook(),
      removeAll: async () => void menuItems.splice(0),
      create: (item: MenuItem) => void menuItems.push(item),
    };
  }
  if (has.windows) api.windows = { update: async () => {} };

  return {
    api,
    scripts,
    menuItems,
    started,
    notes,
    opened,
    origins,
    allowSite: () => permissionAdded.emit(),
    send: (message, tabId) =>
      new Promise((answer) => messages.emit(message, { tab: { id: tabId } }, answer)),
    rightClick: (info) =>
      (api.contextMenus as { onClicked: Hook }).onClicked.emit(info, { id: TAB_ID }),
  };
}

let browserApi: Record<string, unknown>;
/** Extension storage, which the capture path writes a highlight into (16). */
const kept = new Map<string, unknown>();

vi.mock('#imports', () => ({
  // Read through on every access: the background script reads some of these
  // when it loads, and each test loads it against a different Safari.
  browser: new Proxy({} as Record<string | symbol, unknown>, {
    get: (_target, key) => browserApi[key as string],
  }),
  defineBackground: (main: () => void) => main,
  storage: {
    getItem: async (key: string) => kept.get(key) ?? null,
    setItem: async (key: string, value: unknown) => void kept.set(key, value),
    removeItem: async (key: string) => void kept.delete(key),
    watch: () => () => {},
  },
}));

async function start(safari: FakeSafari): Promise<void> {
  browserApi = safari.api;
  vi.resetModules();
  const loaded = await import('../src/entrypoints/background');
  (loaded.default as unknown as () => void)();
}

/**
 * 16. The browser's own PDF viewer is privileged in both engines, so no
 * content script runs there and nothing answers. That is what the background
 * listens for: not a URL ending in `.pdf`, but silence.
 */
it('keeps the passage itself when nothing in the page answers', async () => {
  kept.clear();
  const safari = fakeSafari({ menus: true, windows: true });
  // Nobody home, which is what a privileged page sounds like from here.
  (safari.api.tabs as Record<string, unknown>).sendMessage = async () => {
    throw new Error('Could not establish connection');
  };
  await start(safari);
  safari.allowSite();
  await vi.waitFor(() => expect(safari.menuItems).toHaveLength(2));

  safari.rightClick({
    menuItemId: 'highlight-selection',
    selectionText: '  An amoeba moves by extending   a pseudopod ',
    pageUrl: 'https://example.org/papers/motility.pdf?utm_source=twitter',
  });

  await vi.waitFor(() => expect(kept.size).toBeGreaterThan(0));
  type Kept = { snapshot: string; landing?: string };
  const entries = [...kept.entries()] as Array<[string, Kept[]]>;
  const [key, marks] = entries[0]!;
  // Filed under the page, with the tracking parameters off, like any other.
  expect(key).toBe('local:marks:web:https://example.org/papers/motility.pdf');
  expect(marks[0]!.snapshot).toBe('An amoeba moves by extending a pseudopod');
  // Lost its landing from the first second: there was never a chance to find
  // the passage again, and saying so now is 13 rather than a guess later.
  expect(marks[0]!.landing).toBe('lost');
});

it('leaves it to the page where the page is listening', async () => {
  kept.clear();
  const safari = fakeSafari({ menus: true, windows: true });
  const asked: unknown[] = [];
  (safari.api.tabs as Record<string, unknown>).sendMessage = async (_id: number, message: unknown) => {
    if ((message as { type: string }).type !== 'are-you-there') asked.push(message);
    return { handled: true };
  };
  await start(safari);
  safari.allowSite();
  await vi.waitFor(() => expect(safari.menuItems).toHaveLength(2));

  safari.rightClick({
    menuItemId: 'highlight-selection',
    selectionText: 'An amoeba moves',
    pageUrl: 'https://example.com/post',
  });

  // The content script can do the whole job: find the passage in the
  // document, paint it, and store where it sits. The background must not
  // write a second, landing-less copy beside it.
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect(asked[0]).toEqual({ type: 'highlight-selection' });
  await new Promise((done) => setTimeout(done, 20));
  expect(kept.size).toBe(0);
});

it('hands a picture to the page, which is the only thing that can copy it (18)', async () => {
  kept.clear();
  const safari = fakeSafari({ menus: true, windows: true });
  const asked: unknown[] = [];
  (safari.api.tabs as Record<string, unknown>).sendMessage = async (_id: number, message: unknown) => {
    if ((message as { type: string }).type !== 'are-you-there') asked.push(message);
    return { handled: true };
  };
  await start(safari);
  safari.allowSite();
  await vi.waitFor(() => expect(safari.menuItems).toHaveLength(2));

  safari.rightClick({
    menuItemId: 'highlight-image',
    srcUrl: 'https://example.com/chart.png',
    pageUrl: 'https://example.com/post',
  });

  // The bytes are already decoded in the page, so there is no fallback here
  // the way there is for a selection: a page Kona cannot run in is a picture
  // it cannot keep.
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect(asked[0]).toEqual({ type: 'highlight-image', src: 'https://example.com/chart.png' });
  expect(kept.size).toBe(0);
});

it('switches a site on where there is no menu to rebuild', async () => {
  const safari = fakeSafari({ menus: false, windows: false });
  await start(safari);

  safari.allowSite();

  // Two, not one: since 3e nothing is built in, so a granted claude.ai is a
  // site the user allowed like any other and gets the adapter that knows it.
  // Filtering it out here was the old behaviour, when it came with the build.
  await vi.waitFor(() => expect(safari.scripts).toHaveLength(2));
  expect(safari.scripts.map((each) => each.id).sort()).toEqual(['claude', 'web-pages']);
  expect(safari.scripts.find((each) => each.id === 'web-pages')!.matches).toEqual([
    'https://example.com/*',
  ]);
  expect(safari.scripts.find((each) => each.id === 'claude')!.matches).toEqual([
    'https://*.claude.ai/*',
  ]);
  // And highlighting starts on the page in front, without a reload, which is
  // what a throw on the way past the missing menu used to cost.
  await vi.waitFor(() => expect(safari.started).toEqual(['/content-scripts/web.js']));
});

it('rebuilds the menu where Safari has one', async () => {
  const safari = fakeSafari({ menus: true, windows: true });
  await start(safari);

  safari.allowSite();

  // Two items: a passage anywhere Kona is allowed, and a picture, which only
  // the page can copy (16, 18).
  await vi.waitFor(() => expect(safari.menuItems).toHaveLength(2));
  const [passage, picture] = safari.menuItems;
  expect(passage!.documentUrlPatterns).toContain('https://example.com/*');
  expect(picture!.contexts).toEqual(['image']);
  expect(picture!.documentUrlPatterns).toContain('https://example.com/*');
});

it('offers a passage on a PDF, where nothing of Kona can run (16)', async () => {
  // The browser's own viewer is privileged in both engines, so the menu is
  // the only way in: a right-click hands over the selection without any host
  // permission, which is the documented exception the whole route rests on.
  const safari = fakeSafari({ menus: true, windows: true });
  await start(safari);

  safari.allowSite();

  await vi.waitFor(() => expect(safari.menuItems).toHaveLength(2));
  expect(safari.menuItems[0]!.documentUrlPatterns).toContain('*://*/*.pdf');
  // And never for a picture, because copying one needs the page.
  expect(safari.menuItems[1]!.documentUrlPatterns).not.toContain('*://*/*.pdf');
});

it('opens a highlight with no window to focus', async () => {
  const safari = fakeSafari({ menus: false, windows: false });
  await start(safari);

  void safari.send(
    {
      type: 'open-mark',
      mark: {
        id: 'm1', site: 'web', pageId: 'https://example.com/post', url: 'https://example.com/post',
        message: { role: 'assistant', index: 0, fingerprint: 'x' },
      },
    },
    TAB_ID,
  );

  // The jump is left where that tab will look for it, rather than lost to a
  // throw on the way to a window the phone does not have.
  await vi.waitFor(() =>
    expect(safari.notes[`pending-jump:${TAB_ID}`]).toEqual({
      markId: 'm1',
      pageId: 'https://example.com/post',
    }),
  );
});

/**
 * The first thing anybody does on a chat is allow it and mark something. The
 * script started on that open tab used to be the ordinary-page one whatever
 * the tab was, so what they marked was filed as a web page and was gone from
 * the chat after one reload.
 */
it.each([
  ['https://chatgpt.com/c/abc-1', 'https://chatgpt.com/*', 'chatgpt'],
  ['https://claude.ai/chat/abc-1', 'https://claude.ai/*', 'claude'],
  ['https://gemini.google.com/app/abc1', 'https://gemini.google.com/*', 'gemini'],
])('starts the script that knows %s on the tab in front', async (front, origin, script) => {
  const safari = fakeSafari({ menus: true, windows: true }, { front, origins: [origin] });
  await start(safari);

  safari.allowSite();

  await vi.waitFor(() => expect(safari.started).toEqual([`/content-scripts/${script}.js`]));
  expect(safari.scripts.map((each) => each.id)).toEqual([script]);
});

it('answers the popup though the browser announced the same site at the same moment', async () => {
  const safari = fakeSafari({ menus: true, windows: true });
  await start(safari);

  // What allowing a site really does: both of these, at once. The second used
  // to throw on a script the first had just registered, and say nothing.
  safari.allowSite();
  await safari.send({ type: 'sites-changed' }, TAB_ID);

  expect(safari.scripts.map((each) => each.id).sort()).toEqual(['claude', 'web-pages']);
  // And once is enough: a second start shuts the first one down.
  expect(safari.started).toEqual(['/content-scripts/web.js']);
});

it('offers no picture item where no site is allowed', async () => {
  const safari = fakeSafari({ menus: true, windows: true }, { origins: ['https://example.com/*'] });
  await start(safari);
  safari.allowSite();
  await vi.waitFor(() => expect(safari.menuItems).toHaveLength(2));

  // The last one is taken back. An item with an empty list of places would be
  // offered everywhere, and do nothing in any of them.
  safari.origins.splice(0);
  await safari.send({ type: 'sites-changed' }, TAB_ID);
  expect(safari.menuItems.map((each) => each.id)).toEqual(['highlight-selection']);
});

it('keeps the ordinary-page script out of the chats and the library where every site is allowed', async () => {
  const safari = fakeSafari(
    { menus: true, windows: true },
    { front: 'https://claude.ai/chat/abc-1', origins: ['*://*/*'] },
  );
  await start(safari);
  await safari.send({ type: 'sites-changed' }, TAB_ID);

  const web = safari.scripts.find((each) => each.id === 'web-pages')!;
  expect(web.excludeMatches).toContain('*://*.claude.ai/*');
  expect(web.excludeMatches).toContain(OWN_LIBRARY);
  expect(safari.scripts.find((each) => each.id === 'claude')!.matches).toEqual(['*://*.claude.ai/*']);
  expect(safari.started).toEqual(['/content-scripts/claude.js']);

  // Back to one site: what it was kept out of has to be let go of too.
  safari.origins.splice(0, 1, 'https://example.com/*');
  await safari.send({ type: 'sites-changed' }, TAB_ID);
  expect(safari.scripts).toHaveLength(1);
  expect(safari.scripts[0]).toMatchObject({ id: 'web-pages', excludeMatches: [] });
});

it('never starts on its own library, whatever is allowed', async () => {
  const safari = fakeSafari(
    { menus: true, windows: true },
    { front: 'https://aniketpandey05.github.io/kona/app/', origins: ['*://*/*'] },
  );
  await start(safari);
  await safari.send({ type: 'sites-changed' }, TAB_ID);
  expect(safari.started).toEqual([]);
});

it('answers even when what was asked for failed', async () => {
  const safari = fakeSafari({ menus: true, windows: true });
  (safari.api.scripting as Record<string, unknown>).registerContentScripts = async () => {
    throw new Error('No');
  };
  await start(safari);
  expect(await safari.send({ type: 'sites-changed' }, TAB_ID)).toBeNull();
});

const storedHere = kept;

describe('opening a highlight from the library', () => {
  // Long enough to say which passage it is: a link made of three short words
  // opens the page and aims at nothing.
  const WORDS = 'An amoeba moves by extending part of its body';
  const kept = (url: string, pageId = url) => ({
    type: 'open-mark',
    mark: {
      id: 'm1', site: 'web', pageId, url, snapshot: WORDS, quote: { exact: WORDS, prefix: '', suffix: '' },
      message: { role: 'assistant', index: 0, fingerprint: 'x' },
    },
  });
  const tabs = (safari: FakeSafari) => safari.api.tabs as Record<string, unknown>;

  it('asks the tab already showing that page, and opens nothing', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    const asked: unknown[] = [];
    (safari.api.tabs as Record<string, unknown>).sendMessage = async (_id: number, message: unknown) => {
      asked.push(message);
      return { handled: true };
    };
    await start(safari);

    expect(await safari.send(kept('https://example.com/post'), 1)).toEqual({ opened: true });
    expect(asked).toEqual([
      { type: 'jump-to-mark', markId: 'm1', pageId: 'https://example.com/post' },
    ]);
    expect(safari.opened).toEqual([]);
    // No note either: it would be collected by whatever that tab shows next.
    expect(safari.notes).toEqual({});
  });

  it('is not fooled by a longer address that starts the same way', async () => {
    const safari = fakeSafari({ menus: true, windows: true }, { front: 'https://example.com/post-2' });
    await start(safari);

    await safari.send(kept('https://example.com/post'), 1);

    expect(safari.opened).toEqual(['https://example.com/post']);
    expect(safari.notes['pending-jump:9']).toEqual({ markId: 'm1', pageId: 'https://example.com/post' });
  });

  it('starts Kona in an open tab where nobody answers', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    (safari.api.tabs as Record<string, unknown>).sendMessage = async () => {
      throw new Error('Could not establish connection');
    };
    await start(safari);

    await safari.send(kept('https://example.com/post'), 1);

    expect(safari.started).toEqual(['/content-scripts/web.js']);
    expect(safari.notes[`pending-jump:${TAB_ID}`]).toBeDefined();
  });

  it('leaves the landing to the browser on a site Kona may not run on', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    await start(safari);

    await safari.send(kept('https://other.example/page'), 1);

    expect(safari.opened[0]).toMatch(/^https:\/\/other\.example\/page#:~:text=/);
    expect(safari.notes).toEqual({});
  });

  it('leaves it to the browser while Kona is switched off, which paints nothing', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    await start(safari);
    storedHere.set('local:paused', true);
    try {
      await safari.send(kept('https://example.com/post'), 1);
    } finally {
      storedHere.delete('local:paused');
    }
    expect(safari.opened[0]).toMatch(/^https:\/\/example\.com\/post#:~:text=/);
    expect(safari.notes).toEqual({});
  });

  it('and for words that were never placed on their page, from a phone or a PDF', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    await start(safari);
    const { type, mark } = kept('https://example.com/post');
    const { message: _none, quote: _nor, ...shared } = mark;

    await safari.send({ type, mark: shared }, 1);

    expect(safari.opened[0]).toMatch(/^https:\/\/example\.com\/post#:~:text=/);
    expect(safari.notes).toEqual({});
  });

  it('leaves a note in a tab that is still loading, and starts nothing beside what is coming', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    tabs(safari).query = async () => [{ id: TAB_ID, url: 'https://example.com/post', status: 'loading' }];
    await start(safari);

    expect(await safari.send(kept('https://example.com/post'), 1)).toEqual({ opened: true });

    expect(safari.notes[`pending-jump:${TAB_ID}`]).toBeDefined();
    expect(safari.started).toEqual([]);
    expect(safari.opened).toEqual([]);
  });

  it('leaves the note before it wakes a tab the browser put to sleep', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    tabs(safari).query = async () => [
      { id: TAB_ID, url: 'https://example.com/post', status: 'unloaded', discarded: true },
    ];
    let before: unknown;
    tabs(safari).update = async () => void (before = safari.notes[`pending-jump:${TAB_ID}`]);
    await start(safari);

    expect(await safari.send(kept('https://example.com/post'), 1)).toEqual({ opened: true });

    expect(before).toBeDefined();
    expect(safari.started).toEqual([]);
  });

  it('opens nothing for an address that is not a page', async () => {
    const safari = fakeSafari({ menus: true, windows: true });
    await start(safari);

    expect(await safari.send(kept('javascript:alert(1)'), 1)).toEqual({ opened: false });
    expect(safari.opened).toEqual([]);
  });
});

/**
 * A report or an artifact drawn inside a frame. The page's own script is there
 * and cannot see in, so it says it kept nothing, and that used to count as
 * having handled it: the right-click did nothing at all.
 */
it('keeps the words where the page says it could not place them', async () => {
  kept.clear();
  const front = 'https://chatgpt.com/c/abc-1';
  const safari = fakeSafari({ menus: true, windows: true }, { front, origins: ['https://chatgpt.com/*'] });
  const told: unknown[] = [];
  (safari.api.tabs as Record<string, unknown>).sendMessage = async (_id: number, message: unknown) => {
    told.push(message);
    return { handled: false };
  };
  await start(safari);
  safari.allowSite();
  await vi.waitFor(() => expect(safari.menuItems).toHaveLength(2));

  safari.rightClick({
    menuItemId: 'highlight-selection',
    selectionText: 'What the report concluded',
    pageUrl: front,
  });

  await vi.waitFor(() => expect(told).toContainEqual({ type: 'kept-words-only' }));
  // With the conversation it came out of, not as a web page of its own.
  expect([...kept.keys()]).toEqual(['local:marks:chatgpt:abc-1']);
});

it('does not count its own library as a site somebody allowed', async () => {
  const chrome = fakeSafari({ menus: true, windows: true });
  await start(chrome);
  chrome.allowSite();
  await vi.waitFor(() => expect(chrome.scripts.length).toBeGreaterThan(0));

  expect(chrome.scripts.flatMap((script) => script.matches)).not.toContain(OWN_LIBRARY);
  expect(await chrome.send({ type: 'list-sites' }, TAB_ID)).toEqual([
    'https://*.claude.ai/*',
    'https://example.com/*',
  ]);
});
