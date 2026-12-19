import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentScriptContext } from '#imports';
import type { MessageRef, SiteAdapter } from '../src/adapters/types';
import { UI_TAG } from '../src/content/controller';
import { mountKona } from '../src/content/mount';
import type { Mark } from '../src/core/types';
import type { Gone } from '../src/core/gone';
import { matchApproximately } from '../src/core/quote';
import { browser, createHarnessContext, deliverMessage, insideKona, storage } from './support/imports-mock';

// The real one, counted.
vi.mock('../src/core/quote', async (original) => {
  const quote = await original<typeof import('../src/core/quote')>();
  return { ...quote, matchApproximately: vi.fn(quote.matchApproximately) };
});

/**
 * Kona on a page, whole: the controller, the layer it draws and the page under
 * both. What needs real geometry is tried in a real browser instead. What is
 * here is the part that went wrong without any geometry being involved.
 */

const CHAT = 'https://chat.example/c/one';

/** A chat with whatever `p.turn`s are on the page, and nothing cleverer. */
const chat: SiteAdapter = {
  site: 'chatgpt',
  conversationNoun: 'chat',
  getConversationId: (url) => /\/c\/([^/]+)/.exec(url.pathname)?.[1] ?? null,
  getConversationTitle: () => 'A chat',
  expectsMessages: (url) => url.pathname.startsWith('/c/'),
  getMessages: () =>
    [...document.querySelectorAll('p.turn')].map(
      (el, index): MessageRef => ({ el, index, role: 'assistant', messageId: el.id || undefined }),
    ),
  getContentRoot: (message) => message.el,
  isStreaming: (message) => message.el.hasAttribute('data-writing'),
};

const until = (check: () => void) => vi.waitFor(check, { timeout: 4000, interval: 20 });
const painted = (pen = 'yellow') =>
  [...((CSS.highlights.get(`kona-${pen}`) as unknown as Set<Range>) ?? [])].map(String);
const kept = async () => (await storage.getItem<Mark[]>('local:marks:chatgpt:one')) ?? [];
const shown = () => insideKona!.textContent ?? '';

let stop: (() => void)[] = [];
let announce: () => void = () => undefined;

/**
 * A context that puts everything it is given to undo on `stops`, and whose
 * timers stop with it, as WXT's do: a Kona left over from one test must not
 * go on painting in the next.
 */
function contextFor(stops: (() => void)[]) {
  const context = {
    ...createHarnessContext(),
    setTimeout: (callback: () => void, ms: number) =>
      window.setTimeout(() => {
        if (!context.isInvalid) callback();
      }, ms),
    onInvalidated: (callback: () => void) => void stops.push(callback),
    addEventListener(target: EventTarget, type: string, handler: () => void, options?: object) {
      if (type === 'wxt:locationchange') announce = handler;
      target.addEventListener(type, handler, options);
      stops.push(() => target.removeEventListener(type, handler, options));
    },
  };
  stops.push(() => void (context.isInvalid = true));
  return context;
}

async function start(adapter = chat): Promise<void> {
  await mountKona(contextFor(stop) as unknown as ContentScriptContext, adapter);
}

function select(from: Node, start: number, to: Node, end: number): void {
  const range = document.createRange();
  range.setStart(from, start);
  range.setEnd(to, end);
  const selection = getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

const mark = (id: string, exact: string, rest: Partial<Mark> = {}): Mark => ({
  id,
  site: 'chatgpt',
  pageId: 'one',
  pageTitle: 'A chat',
  url: CHAT,
  message: { messageId: 'm1', role: 'assistant', index: 0, fingerprint: 'none' },
  quote: { exact, prefix: '', suffix: '', start: 0 },
  label: '',
  color: 'yellow',
  snapshot: exact,
  createdAt: 1,
  updatedAt: 1,
  ...rest,
});

beforeEach(() => {
  vi.stubGlobal('Highlight', class extends Set<Range> { priority = 0; });
  vi.stubGlobal('CSS', { highlights: new Map() });
  localStorage.clear();
  history.replaceState(null, '', '/c/one');
  document.body.innerHTML = `
    <main>
      <p class="turn" id="m1">The cell stiffens its outer layer into a gel.</p>
      <p class="turn" id="m2">Then it flows forward and the gel melts again.</p>
    </main>
    <aside><p id="report">A report that is in no message at all.</p></aside>
    <nav><a id="other">Another chat altogether</a></nav>`;
});

afterEach(() => {
  for (const each of stop) each();
  stop = [];
  for (const host of document.querySelectorAll(UI_TAG)) host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('what a page can reach', () => {
  it('is not the panel: the layer is there and closed', async () => {
    await start();
    const host = document.querySelector(UI_TAG)!;
    expect(host).not.toBeNull();
    expect(host.shadowRoot).toBeNull();
    await until(() => expect(insideKona!.querySelector('.kona-rest')).not.toBeNull());
  });

  it('is not the shortcuts either: a press a script made up is ignored', async () => {
    await start();
    const words = document.getElementById('m1')!.firstChild!;
    select(words, 4, words, 8);
    document.dispatchEvent(
      new KeyboardEvent('keyup', { altKey: true, shiftKey: true, code: 'KeyH', key: 'H' }),
    );
    await new Promise((done) => setTimeout(done, 50));
    expect(await kept()).toEqual([]);
  });

  it('leaves the note pad open while you are pressing things inside it', async () => {
    // Nothing is laid out here, and the bar goes where the words are.
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([
      new DOMRect(20, 200, 120, 18),
    ] as unknown as DOMRectList);
    await storage.setItem('local:marks:chatgpt:one', [mark('a', 'stiffens its outer layer')]);
    await start();
    await until(() => expect(painted()).toEqual(['stiffens its outer layer']));
    await until(() => expect(insideKona!.querySelector('.kona-rest')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-rest')!.click();
    await until(() => expect(insideKona!.querySelector('.kona-panel-card')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-panel-card')!.click();
    await until(() => expect(insideKona!.querySelector('.kona-bar-action')).not.toBeNull());
    [...insideKona!.querySelectorAll<HTMLElement>('.kona-bar-action')]
      .find((each) => /note/i.test(each.textContent ?? ''))!
      .click();
    await until(() => expect(insideKona!.querySelector('textarea')).not.toBeNull());
    const pad = insideKona!.querySelector('textarea')!;
    const press = () => new MouseEvent('mousedown', { bubbles: true, composed: true });

    await new Promise((done) => setTimeout(done, 60));
    pad.dispatchEvent(press());
    await new Promise((done) => setTimeout(done, 60));
    expect(insideKona!.querySelector('textarea')).not.toBeNull();

    document.getElementById('m2')!.dispatchEvent(press());
    await until(() => expect(insideKona!.querySelector('textarea')).toBeNull());
  });
});

describe('keys typed into a note', () => {
  it('are not heard by the page, and Kona still answers them', async () => {
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([
      new DOMRect(20, 200, 120, 18),
    ] as unknown as DOMRectList);
    await storage.setItem('local:marks:chatgpt:one', [mark('a', 'stiffens its outer layer')]);
    await start();
    await until(() => expect(painted()).toEqual(['stiffens its outer layer']));
    await until(() => expect(insideKona!.querySelector('.kona-rest')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-rest')!.click();
    await until(() => expect(insideKona!.querySelector('.kona-panel-card')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-panel-card')!.click();
    await until(() => expect(insideKona!.querySelector('.kona-bar-action')).not.toBeNull());
    [...insideKona!.querySelectorAll<HTMLElement>('.kona-bar-action')]
      .find((each) => /note/i.test(each.textContent ?? ''))!
      .click();
    await until(() => expect(insideKona!.querySelector('textarea')).not.toBeNull());

    // A page's shortcuts, listening on the way in, as the ones that took letters did.
    const heard: string[] = [];
    const listen = (event: KeyboardEvent) => heard.push(event.key);
    document.addEventListener('keydown', listen, true);
    window.addEventListener('keydown', listen, true);
    stop.push(() => {
      document.removeEventListener('keydown', listen, true);
      window.removeEventListener('keydown', listen, true);
    });
    const pad = insideKona!.querySelector('textarea')!;
    const key = (name: string) =>
      pad.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }));
    key('j');
    expect(heard).toEqual([]);
    key('Escape');
    await until(() => expect(insideKona!.querySelector('textarea')).toBeNull());
    expect(heard).toEqual([]);

    // And the page's own keys are its own.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true, composed: true }));
    expect(heard).toEqual(['k', 'k']);
  });
});

describe('the name of the layer', () => {
  // A page that knew it could define it before Kona started, and be handed
  // the closed layer by the browser.
  it('cannot be known before Kona has started', () => {
    expect(UI_TAG).toMatch(/^kona-ui-[0-9a-f]{16}$/);
  });
});

describe('a second Kona started in the same tab', () => {
  it('keeps a right-click highlight once, and where it can be found', async () => {
    type Listener = (message: unknown, sender: unknown, answer: (response: unknown) => void) => unknown;
    const listening = new Set<Listener>();
    vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation((each) => void listening.add(each));
    vi.spyOn(browser.runtime.onMessage, 'removeListener').mockImplementation(
      (each) => void listening.delete(each),
    );
    // The first copy, shut down the way WXT shuts one down when another starts.
    const first: (() => void)[] = [];
    await mountKona(contextFor(first) as unknown as ContentScriptContext, chat);
    for (const each of first) each();
    await start();

    const words = document.getElementById('m1')!.firstChild!;
    select(words, 4, words, 28);
    const answers: unknown[] = [];
    // `true`, not a promise: it is the one way every browser waits for an answer.
    for (const each of listening) {
      expect(each({ type: 'highlight-selection' }, {}, (response) => answers.push(response))).toBe(true);
    }
    await until(() => expect(answers).toEqual([{ handled: true }]));
    await until(async () => expect(await kept()).toHaveLength(1));
    expect((await kept())[0]!.quote?.exact).toBe('cell stiffens its outer ');
    await until(() => expect(painted()).toEqual(['cell stiffens its outer ']));
  });
});

describe('the right-click menu while Kona is switched off', () => {
  it('keeps the words where they can be found, and paints them once it is on', async () => {
    await storage.setItem('local:paused', true);
    let hear: ((message: unknown, sender: unknown, answer: (response: unknown) => void) => unknown) | undefined;
    vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation((each) => void (hear = each));
    await start();

    const words = document.getElementById('m1')!.firstChild!;
    select(words, 4, words, 28);
    const answer = vi.fn();
    hear!({ type: 'highlight-selection' }, {}, answer);

    await until(() => expect(answer).toHaveBeenCalledWith({ handled: true }));
    await until(async () => expect(await kept()).toHaveLength(1));
    expect((await kept())[0]).toMatchObject({ quote: { exact: 'cell stiffens its outer ' }, message: { messageId: 'm1' } });
    expect(painted()).toEqual([]);

    await storage.setItem('local:paused', false);
    await until(() => expect(painted()).toEqual(['cell stiffens its outer ']));
  });
});

describe('an address nobody has gone to', () => {
  it('leaves the page you are on alone, and files what you keep under it', async () => {
    await storage.setItem('local:marks:chatgpt:one', [mark('a', 'stiffens its outer layer')]);
    await start();
    await until(() => expect(painted()).toHaveLength(1));
    // A download, an email link, a click the site undid: announced, never reached.
    announce();
    await new Promise((done) => setTimeout(done, 50));
    expect(painted()).toEqual(['stiffens its outer layer']);
  });

  it('is followed once it is the address', async () => {
    await storage.setItem('local:marks:chatgpt:one', [mark('a', 'stiffens its outer layer')]);
    await start();
    await until(() => expect(painted()).toHaveLength(1));
    history.pushState(null, '', '/c/two');
    announce();
    await until(() => expect(painted()).toHaveLength(0));
  });
});

describe('a chat the site keeps in the page and only shows', () => {
  it('is painted soon after it is shown, though only its style changed', async () => {
    document.querySelector('main')!.insertAdjacentHTML(
      'afterend',
      '<section id="later" hidden><p class="turn" id="n1">Water crosses the membrane towards the salt.</p></section>',
    );
    const showing: SiteAdapter = {
      ...chat,
      getMessages: () => chat.getMessages().filter((each) => !each.el.closest('[hidden]')),
    };
    await storage.setItem('local:marks:chatgpt:two', [
      mark('n', 'crosses the membrane', { pageId: 'two', message: { messageId: 'n1', role: 'assistant', index: 0, fingerprint: 'none' } }),
    ]);
    await start(showing);
    history.pushState(null, '', '/c/two');
    announce();
    await new Promise((done) => setTimeout(done, 60));
    document.querySelector('main')!.hidden = true;
    document.getElementById('later')!.hidden = false;
    await until(() => expect(painted()).toEqual(['crosses the membrane']));
  });
});

describe('a chat given its own address after it began', () => {
  it('takes what was kept in it to that address', async () => {
    history.replaceState(null, '', '/c/WEB:1');
    const provisional: SiteAdapter = { ...chat, isProvisional: (id) => id.startsWith('WEB:') };
    const under = async (id: string) => (await storage.getItem<Mark[]>(`local:marks:chatgpt:${id}`)) ?? [];
    await start(provisional);
    const words = document.getElementById('m1')!.firstChild!;
    select(words, 4, words, 28);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await until(() => expect(insideKona!.querySelector('.kona-bar-pen')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-bar-pen')!.click();
    await until(async () => expect(await under('WEB:1')).toHaveLength(1));

    history.replaceState(null, '', '/c/real-one');
    announce();
    await until(async () => expect((await under('real-one')).map((each) => each.url)).toEqual([`${location.origin}/c/real-one`]));
    expect(await under('WEB:1')).toEqual([]);
    await until(() => expect(painted()).toEqual(['cell stiffens its outer ']));
  });

  it('leaves them where they were when the next address is another chat', async () => {
    history.replaceState(null, '', '/c/WEB:1');
    const provisional: SiteAdapter = { ...chat, isProvisional: (id) => id.startsWith('WEB:') };
    await storage.setItem('local:marks:chatgpt:WEB:1', [mark('w', 'stiffens its outer layer', { pageId: 'WEB:1' })]);
    await start(provisional);
    await until(() => expect(painted()).toHaveLength(1));
    // A different chat: none of the same messages.
    document.querySelector('main')!.innerHTML = '<p class="turn" id="x1">Something else entirely.</p>';
    history.replaceState(null, '', '/c/real-two');
    announce();
    await until(() => expect(painted()).toHaveLength(0));
    expect(await storage.getItem<Mark[]>('local:marks:chatgpt:real-two')).toBeNull();
    expect(await storage.getItem<Mark[]>('local:marks:chatgpt:WEB:1')).toHaveLength(1);
  });
});

describe('coming back to a page soon after leaving it', () => {
  it('gives it its own time before writing a passage down as lost', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'Date'] });
    try {
      const page: SiteAdapter = {
        ...chat,
        site: 'web',
        conversationNoun: 'page',
        getConversationId: (url) => url.pathname,
        expectsMessages: undefined,
        getMessages: () => [{ el: document.querySelector('main')!, role: 'assistant', index: 0 }],
      };
      history.replaceState(null, '', '/a');
      const away = mark('x', 'Words that arrive late on page a.', { site: 'web', pageId: '/a', url: `${location.origin}/a` });
      await storage.setItem('local:marks:web:/a', [away]);
      await start(page);
      await vi.advanceTimersByTimeAsync(2000);
      history.pushState(null, '', '/b');
      announce();
      await vi.advanceTimersByTimeAsync(2000);
      history.pushState(null, '', '/a');
      announce();
      // Twelve seconds after the first visit began, eight into this one.
      await vi.advanceTimersByTimeAsync(8500);
      const [held] = (await storage.getItem<Mark[]>('local:marks:web:/a')) ?? [];
      expect(held!.landing).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('being sent to a highlight', () => {
  it('waits for the words, which arrive after the highlight does', async () => {
    const words = document.querySelector('main')!.innerHTML;
    document.querySelector('main')!.innerHTML = '';
    await storage.setItem('local:marks:chatgpt:one', [mark('a', 'stiffens its outer layer')]);
    await start();
    deliverMessage({ type: 'jump-to-mark', markId: 'a', pageId: 'one' });
    await new Promise((done) => setTimeout(done, 900));
    expect(shown()).not.toMatch(/could not find/i);

    document.querySelector('main')!.innerHTML = words;
    await until(() =>
      expect([...(CSS.highlights.get('kona-flash') as unknown as Set<Range>)].map(String)).toEqual([
        'stiffens its outer layer',
      ]),
    );
    expect(shown()).not.toMatch(/could not find/i);
  });

  it('asks the background to open one that is on another page', async () => {
    const asked = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ opened: true } as never);
    const elsewhere = mark('z', 'kept on another page', { site: 'web', pageId: 'https://a.example/' });
    await storage.setItem('local:marks:web:https://a.example/', [elsewhere]);
    await storage.setItem('local:spaces', [{ id: 's', name: 'Cells', markIds: ['z'] }]);
    await storage.setItem('local:active-space', 's');
    await start();
    await until(() => expect(insideKona!.querySelector('.kona-rest')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-rest')!.click();
    await until(() => expect(insideKona!.querySelectorAll('.kona-panel-tab')).toHaveLength(2));
    insideKona!.querySelectorAll<HTMLElement>('.kona-panel-tab')[1]!.click();
    await until(() => expect(shown()).toContain('kept on another page'));
    insideKona!.querySelector<HTMLElement>('.kona-panel-card')!.click();
    await until(() =>
      expect(asked).toHaveBeenCalledWith({
        type: 'open-mark',
        mark: expect.objectContaining({ id: 'z' }),
      }),
    );
    asked.mockRestore();
  });
});

/** Lets go of the mouse over the selection and picks the first pen. */
const keep = async () => {
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  await until(() => expect(insideKona!.querySelector('.kona-bar-pen')).not.toBeNull());
  insideKona!.querySelector<HTMLElement>('.kona-bar-pen')!.click();
  await until(async () => expect(await kept()).toHaveLength(1));
};

describe('what is written down about a highlight', () => {
  it('says what a browser can find, for a link that works without Kona', async () => {
    await start();
    const words = document.getElementById('m1')!.firstChild!;
    // From the middle of one word to the middle of another, as hands do it.
    select(words, 6, words, 30);
    await keep();
    const [made] = await kept();
    expect(made!.quote!.exact).toBe('ll stiffens its outer la');
    expect(made!.quote!.landing).toEqual({ start: 'cell stiffens its outer layer' });
  });

  it('keeps the cells of a table apart in the copy somebody reads', async () => {
    document.getElementById('m1')!.outerHTML =
      '<p class="turn" id="m1"></p>';
    const table = document.createElement('table');
    table.innerHTML = '<tr><td style="display:table-cell">Adults</td><td style="display:table-cell">500 mg</td></tr>';
    document.getElementById('m1')!.append(table);
    const [first, second] = [...table.querySelectorAll('td')];
    await start();
    select(first!.firstChild!, 0, second!.firstChild!, 6);
    await keep();
    const [made] = await kept();
    expect(made!.snapshot).toBe('Adults 500 mg');
    expect(made!.quote!.exact).toBe('Adults500 mg');
  });
});

describe('a page served over plain http', () => {
  // Where crypto.randomUUID does not exist, and nothing could be kept.
  it('keeps what you mark all the same', async () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: <T extends ArrayBufferView>(into: T) => real.getRandomValues(into) });
    await start();
    const words = document.getElementById('m1')!.firstChild!;
    select(words, 4, words, 28);
    await keep();
    expect((await kept())[0]!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('a delete taken back', () => {
  it('takes the record of it back too, so a sync does not do it again', async () => {
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([
      new DOMRect(20, 200, 120, 18),
    ] as unknown as DOMRectList);
    await storage.setItem('local:marks:chatgpt:one', [mark('a', 'stiffens its outer layer')]);
    await start();
    await until(() => expect(insideKona!.querySelector('.kona-rest')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-rest')!.click();
    await until(() => expect(insideKona!.querySelector('.kona-panel-card')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-panel-card')!.click();
    await until(() => expect(insideKona!.querySelector('.kona-bar-action--danger')).not.toBeNull());
    insideKona!.querySelector<HTMLElement>('.kona-bar-action--danger')!.click();
    const gone = async () => (await storage.getItem<Gone[]>('local:gone')) ?? [];
    await until(async () => expect((await gone()).map((each) => each.id)).toEqual(['a']));
    const at = (await gone())[0]!.at;

    const undo = () =>
      [...insideKona!.querySelectorAll<HTMLElement>('button')].find((each) => /undo/i.test(each.textContent ?? ''));
    await until(() => expect(undo()).toBeDefined());
    undo()!.click();
    await until(async () => expect(await gone()).toEqual([]));
    const [back] = await kept();
    expect(back!.id).toBe('a');
    expect(back!.updatedAt).toBeGreaterThanOrEqual(at);
  });
});

describe('a passage that has gone, on a page that keeps changing', () => {
  it('is looked for once and then left alone, however often the page changes', async () => {
    vi.mocked(matchApproximately).mockClear();
    await storage.setItem('local:marks:chatgpt:one', [
      mark('a', 'stiffens its outer layer'),
      mark('b', 'A sentence about an entirely different matter, long enough to be looked for.'),
    ]);
    await start();
    await until(() => expect(painted()).toHaveLength(1));
    const once = vi.mocked(matchApproximately).mock.calls.length;
    expect(once).toBeGreaterThan(0);
    const { length } = vi.mocked(matchApproximately).mock.calls;
    for (let i = 0; i < 5; i++) {
      document.querySelector('aside')!.append(`change ${i}`);
      await new Promise((done) => setTimeout(done, 250));
    }
    expect(vi.mocked(matchApproximately).mock.calls).toHaveLength(length);
    expect(painted()).toEqual(['stiffens its outer layer']);
  });
});

describe('a passage edited a little, on a page that takes a while to read', () => {
  it('is looked for, however long reading the page took', async () => {
    // Every question about the time says 25ms have passed: a page big enough
    // that reading it uses up the time there is for looking, many times over.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 25));
    await storage.setItem('local:marks:chatgpt:one', [
      mark('a', 'The cell stiffens its outer layer into a thick gel.'),
    ]);
    await start();
    await until(() => expect(painted().join('')).toContain('stiffens its outer layer'));
  });

  it('leaves a still page alone once it has looked', async () => {
    const LOST = 'Another sentence that is on no page at all, and long enough to be looked for.';
    // Only this one's looks: Kona from an earlier test may still be about.
    const looks = () =>
      vi.mocked(matchApproximately).mock.calls.filter(([, quote]) => quote.exact === LOST).length;
    await storage.setItem('local:marks:chatgpt:one', [mark('b', LOST)]);
    await start();
    await until(() => expect(looks()).toBeGreaterThan(0));
    const looked = looks();
    // Past the time a lost one may be looked for again, with nothing changed.
    await new Promise((done) => setTimeout(done, 2600));
    expect(looks()).toBe(looked);
  });
});

describe('words that are not all in one message', () => {
  it('are kept whole when they run from one reply into the next', async () => {
    await start();
    select(
      document.getElementById('m1')!.firstChild!,
      34,
      document.getElementById('m2')!.firstChild!,
      21,
    );
    await keep();
    const [made] = await kept();
    expect(made!.snapshot).toContain('into a gel.');
    expect(made!.snapshot).toContain('Then it flows forward');
    expect(painted().join('')).toContain('Then it flows forward');
  });

  it('are kept whole when you let go below the last line, on the buttons under a reply', async () => {
    document.getElementById('m2')!.insertAdjacentHTML('afterend', '<div id="row"><button>Copy</button></div>');
    await start();
    select(
      document.getElementById('m1')!.firstChild!,
      34,
      document.querySelector('#row button')!.firstChild!,
      2,
    );
    await keep();
    const [made] = await kept();
    expect(made!.snapshot).toContain('into a gel.');
    expect(made!.snapshot).toContain('the gel melts again.');
  });

  it('are kept from finished replies while another one is being written', async () => {
    document.querySelector('main')!.insertAdjacentHTML('beforeend', '<p class="turn" id="m3" data-writing>Still being wr</p>');
    // As Claude's does it: whatever holds the reply being written is being written.
    const claudeLike: SiteAdapter = {
      ...chat,
      isStreaming: (message) => {
        const writing = document.querySelector('[data-writing]');
        return !!writing && (message.el === writing || message.el.contains(writing) || writing.contains(message.el));
      },
    };
    await start(claudeLike);
    select(document.getElementById('m1')!.firstChild!, 34, document.getElementById('m2')!.firstChild!, 21);
    await keep();
    expect((await kept())[0]!.snapshot).toContain('Then it flows forward');
  });

  it('are kept from beside the chat, and found again there', async () => {
    await start();
    const report = document.getElementById('report')!.firstChild!;
    select(report, 2, report, 8);
    await keep();
    expect((await kept())[0]!.snapshot).toBe('report');
    expect(painted()).toEqual(['report']);
  });

  it('are not offered from the list of your other chats', async () => {
    await start();
    const other = document.getElementById('other')!.firstChild!;
    select(other, 0, other, 12);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await new Promise((done) => setTimeout(done, 80));
    expect(insideKona!.querySelector('.kona-bar-pen')).toBeNull();
  });

  it('wait for the second reply as much as for the first', async () => {
    document.getElementById('m2')!.setAttribute('data-writing', '');
    await start();
    select(
      document.getElementById('m1')!.firstChild!,
      34,
      document.getElementById('m2')!.firstChild!,
      21,
    );
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await until(() => expect(insideKona!.querySelector('.kona-bar')).not.toBeNull());
    expect(insideKona!.querySelector('.kona-bar-pen')).toBeNull();
  });
});

describe('a chat whose layout has moved', () => {
  it('is said to be one, and goes on being painted', async () => {
    const now = vi.spyOn(Date, 'now');
    const started = Date.now();
    await storage.setItem('local:marks:chatgpt:one', [mark('a', 'stiffens its outer layer')]);
    for (const each of document.querySelectorAll('p.turn')) each.className = 'renamed';
    await start();
    expect(painted()).toHaveLength(0);
    now.mockReturnValue(started + 6000);
    document.body.append('something the page does later');
    await until(() => expect(insideKona!.querySelector('.kona-rest--blind')).not.toBeNull());
    expect(painted()).toEqual(['stiffens its outer layer']);
    now.mockRestore();
  });
});
