/**
 * Loads the extension that was just built into a real browser and does what a
 * person would: keep a passage, leave, come back, land on it.
 *
 *     npm run build && npm run build:web
 *     npm run smoke
 *
 * The unit tests run in an imitation of a browser that draws nothing, scrolls
 * nothing and has no extensions in it. They were all green on the day the
 * library could not read its own backup back in, so this asks the one question
 * they cannot: does the thing in `.output` work.
 *
 * Three sites are answered from here rather than from the network: an ordinary
 * article, a ChatGPT conversation in the shapes `tests/support/chatPages.ts` describes,
 * and Kona's own library from `.output/site`. Anything else Kona asks for is a
 * failure, which is how *it makes no requests* is checked rather than said.
 *
 * **It says nothing about the real ChatGPT.** The conversation is a copy.
 *
 * The browser's own permission prompt cannot be pressed by a script, so the
 * copy of the extension tested here has the two sites written into its
 * manifest as already allowed. Nothing else about the build is changed.
 */

import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

// Long, because a busy machine is slow and not broken. Nothing here waits it
// out unless something is wrong.
const PATIENCE = 20_000;
const BUILT = resolve('.output/chrome-mv3');
const SITE = resolve('.output/site');
for (const [what, how] of [
  [join(BUILT, 'manifest.json'), 'npm run build'],
  [join(SITE, 'app/index.html'), 'npm run build:web'],
]) {
  if (existsSync(what)) continue;
  console.error(`${what} is not there. Run ${how} first.`);
  process.exit(1);
}

const ARTICLE = 'https://reading.test/article';
const CHAT = 'https://chatgpt.com/c/smoke';
const LIBRARY = 'https://aniketpandey05.github.io/kona/app/';

// What gets kept, and it has to be the second copy of these words that comes
// back, because a passage that is on a page twice is where landing goes wrong.
const SENTENCE = 'The shape of the work changes when nobody can see all of it at once.';
const filler = (from, count) =>
  Array.from(
    { length: count },
    (_, i) => `<p>Paragraph ${from + i} says something about tides, and then says it again in other words so that the page is long enough to have to scroll.</p>`,
  ).join('\n');

let edited = false;
const article = () => `<!doctype html><html lang="en"><head><title>An article</title>
<style>html { scroll-behavior: smooth } body { font: 18px/1.6 serif; max-width: 640px; margin: 40px auto }</style></head>
<body><main><h1>An article</h1>
${edited ? '<p id="new">A correction was added at the top of this article after it was published.</p>' : ''}
<p>It is often said in meetings. ${SENTENCE} Then somebody orders lunch.</p>
${filler(1, 40)}
<p id="wanted">So the second time it is meant. ${SENTENCE} That is the whole argument, and the rest of this is detail.</p>
${filler(41, 20)}
<p id="other">Café owners measure this in chairs.</p>
</main></body></html>`;

/*
 * A page that tries to get into Kona's layer. Kona starts after the page's
 * own scripts, so a page that knows the layer's name can define it first, and
 * the browser then runs the page's constructor for Kona's element, which asks
 * for the closed root through attachInternals. This one also watches for any
 * name that looks like Kona's and defines it the moment it appears.
 */
const HOSTILE = 'https://reading.test/hostile';
const hostile = () => `<!doctype html><html lang="en"><head><title>A page</title><script>
window.grabbed = [];
const Grab = () => class extends HTMLElement {
  constructor() { super(); try { grabbed.push(this.attachInternals()); } catch (error) { grabbed.push(String(error)); } }
};
customElements.define('kona-ui', Grab());
new MutationObserver((changes) => {
  for (const change of changes) for (const node of change.addedNodes) {
    if (node.localName?.startsWith('kona-ui') && !customElements.get(node.localName)) customElements.define(node.localName, Grab());
  }
}).observe(document, { childList: true, subtree: true });
</script></head><body><main><p>${SENTENCE}</p></main></body></html>`;

/*
 * Pages where something other than the page itself does the scrolling, as
 * templates and chat sites arrange it, and one block taller than the screen.
 * Each holds one passage that was kept, and pressing it in the panel has to
 * put the words themselves on the screen.
 */
const KEPT = 'These are the words that somebody kept from this page last week.';
const around = (from, count) => filler(from, count) + `<p>${KEPT}</p>` + filler(from + count, count);
const LAYOUTS = {
  'the body scrolls': `<style>html, body { height: 100%; margin: 0; overflow-x: hidden }</style><main>${around(0, 60)}</main>`,
  'the body scrolls and the root does not': `<style>html { height: 100%; overflow: hidden } body { height: 100%; margin: 0; overflow: auto }</style><main>${around(0, 60)}</main>`,
  'a box with its scrollbar hidden, moved by script': `<style>html, body { height: 100%; margin: 0; overflow: hidden } #s { height: 100%; overflow: hidden }</style><div id="s"><main>${around(0, 60)}</main></div><script>s.addEventListener('wheel', (e) => { s.scrollTop += e.deltaY })</script>`,
  'a list laid out from the bottom up': `<style>html, body { height: 100%; margin: 0; overflow: hidden } #s { height: 100%; overflow: auto; display: flex; flex-direction: column-reverse }</style><div id="s"><main>${around(0, 60)}</main></div>`,
  'a box cut off at a height': `<main>${filler(0, 30)}<div style="max-height: 150px; overflow: hidden; border: 1px solid">${around(30, 10)}</div>${filler(60, 60)}</main>`,
  'a block taller than the screen': `<main>${filler(0, 5)}<pre>${Array.from({ length: 300 }, (_, i) => (i === 279 ? KEPT : `line ${i + 1} of a long listing`)).join('\n')}</pre>${filler(5, 5)}</main>`,
};
const layoutAt = (name) => `https://reading.test/layout/${encodeURIComponent(name.replaceAll(' ', '-'))}`;
const layout = (name) => `<!doctype html><html lang="en"><head><title>${name}</title></head><body>${LAYOUTS[name]}</body></html>`;

const ANSWER = 'Threads run inside a process and share its memory with every other thread there.';
const turn = (i, question, answer) => `<div data-turn-key="t${i}"><div data-talvt-turn-state="complete">
<div data-chatgpt-search-message-ids="u${i}"><div data-content-search-unit-key="t${i}:0:user"><div data-user-message-bubble=""><div class="whitespace-pre-wrap">${question}</div></div></div></div>
<div data-content-search-unit-key="t${i}:1:assistant"><div data-chatgpt-selection-message-id="a${i}"><div data-markdown-text-style="assistant-message"><p>${answer}</p></div></div></div>
</div></div>`;
// The messages arrive after the page does, as they do on a site built this way.
const chat = () => `<!doctype html><html lang="en"><head><title>Processes and threads</title></head>
<body><main id="thread"></main><script>
setTimeout(() => { document.getElementById('thread').innerHTML = ${JSON.stringify(
  [
    ...Array.from({ length: 12 }, (_, i) => turn(i, `Question number ${i}?`, `An answer to question ${i}, long enough to take up a line or two of the conversation.`)),
    turn(12, 'What is a thread?', ANSWER),
    ...Array.from({ length: 12 }, (_, i) => turn(13 + i, `Question number ${13 + i}?`, `An answer to question ${13 + i}, long enough to take up a line or two.`)),
  ].join(''),
)} }, 600);
</script></body></html>`;

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

/* ------------------------------------------------------------------ */

const work = mkdtempSync(join(tmpdir(), 'kona-smoke-'));
const extension = join(work, 'extension');
cpSync(BUILT, extension, { recursive: true });
const manifestPath = join(extension, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (manifest.host_permissions?.length) {
  console.error('The build asks for sites at install:', manifest.host_permissions);
  process.exit(1);
}
manifest.host_permissions = ['https://reading.test/*', 'https://chatgpt.com/*'];
writeFileSync(manifestPath, JSON.stringify(manifest));

const context = await chromium.launchPersistentContext(join(work, 'profile'), {
  // The Chrome people have, with a profile of its own that is thrown away.
  channel: 'chrome',
  headless: process.env.HEADED !== '1',
  viewport: { width: 1280, height: 800 },
  acceptDownloads: true,
  ignoreDefaultArgs: ['--disable-extensions'],
  // And nothing that gets past the answers below can reach anywhere.
  args: ['--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP * ~NOTFOUND'],
});

const host = context.browser();

/*
 * Every request the browser makes is answered here, at the browser and not at
 * the page. A page opened by the extension starts loading before anything that
 * belongs to the page can be put in its way, and the first version of this
 * went to the real ChatGPT.
 */
const strays = [];
const answer = (address) => {
  const url = new URL(address);
  const html = (body) => ({ status: 200, type: 'text/html; charset=utf-8', body: Buffer.from(body) });
  if (url.href.startsWith(ARTICLE)) return html(article());
  if (url.href.startsWith(HOSTILE)) return html(hostile());
  const shape = Object.keys(LAYOUTS).find((name) => url.href === layoutAt(name));
  if (shape) return html(layout(shape));
  if (url.href.startsWith(CHAT)) return html(chat());
  if (url.href.startsWith('https://aniketpandey05.github.io/kona/')) {
    const path = url.pathname.replace('/kona/', '');
    const file = join(SITE, path === '' || path.endsWith('/') ? `${path}index.html` : path);
    if (existsSync(file)) {
      return { status: 200, type: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) };
    }
  } else if (!url.pathname.endsWith('favicon.ico')) {
    strays.push(url.href);
  }
  return { status: 404, type: 'text/plain', body: Buffer.alloc(0) };
};
const network = await host.newBrowserCDPSession();
network.on('Fetch.requestPaused', ({ requestId, request }) => {
  const { status, type, body } = answer(request.url);
  network
    .send('Fetch.fulfillRequest', {
      requestId,
      responseCode: status,
      responseHeaders: [{ name: 'content-type', value: type }],
      body: body.toString('base64'),
    })
    // The page that asked has gone.
    .catch(() => undefined);
});
await network.send('Fetch.enable', { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] });

// Chrome stopped taking an extension from the command line in version 137, and
// this is the way that replaced it.
const started = context.waitForEvent('serviceworker');
await (await host.newBrowserCDPSession()).send('Extensions.loadUnpacked', { path: extension });
const worker = await started;

/* ------------------------------------------------------------------ */

const until = async (what, ask, within = PATIENCE) => {
  const end = Date.now() + within;
  let last;
  for (;;) {
    last = await ask();
    if (last) return last;
    if (Date.now() > end) throw new Error(`waited ${within / 1000}s for ${what}`);
    await new Promise((done) => setTimeout(done, 100));
  }
};

const sessions = new Map();
const cdp = async (page) => {
  if (!sessions.has(page)) sessions.set(page, await context.newCDPSession(page));
  return sessions.get(page);
};

/**
 * What a screen reader would be told is there.
 *
 * Kona's panel is closed to the page it sits in, and to a script in that page,
 * so this reads it the way assistive technology does. That makes it two checks
 * for the price of one: a control with no name cannot be pressed here either.
 */
const named = async (page, role, name) => {
  const { nodes } = await (await cdp(page)).send('Accessibility.getFullAXTree');
  return nodes.find(
    (node) =>
      !node.ignored &&
      node.role?.value === role &&
      (typeof name === 'string' ? node.name?.value === name : name.test(node.name?.value ?? '')),
  );
};
const see = (page, role, name, within) =>
  until(`a ${role} called ${name}`, () => named(page, role, name), within);
const gone = (page, role, name) =>
  until(`the ${role} called ${name} to go`, async () => !(await named(page, role, name)));
const press = async (page, role, name) => {
  const node = await see(page, role, name);
  // Where it has stopped, as a person would press it. A control read while it
  // is still being put in place is pressed where it no longer is.
  const where = async () => {
    const { model } = await (await cdp(page)).send('DOM.getBoxModel', { backendNodeId: node.backendDOMNodeId });
    const [x1, y1, , , x2, y2] = model.content;
    return [(x1 + x2) / 2, (y1 + y2) / 2];
  };
  let at = await where();
  await until(`the ${role} called ${name} to stay put`, async () => {
    await new Promise((done) => setTimeout(done, 100));
    const now = await where();
    const still = now[0] === at[0] && now[1] === at[1];
    at = now;
    return still;
  });
  await page.mouse.click(at[0], at[1]);
};

/** What Kona is showing, the way a screen reader is told it, for a failure to say. */
const showing = async (page) => {
  const { nodes } = await (await cdp(page)).send('Accessibility.getFullAXTree');
  const kinds = new Set(['button', 'textbox', 'dialog', 'group', 'status']);
  const seen = nodes
    .filter((node) => !node.ignored && kinds.has(node.role?.value) && node.name?.value)
    .map((node) => `${node.role.value} "${node.name.value}"`);
  const there = await page.evaluate(() => ({
    focus: document.activeElement?.tagName.toLowerCase(),
    scrolled: Math.round(scrollY),
  }));
  return `showing ${seen.join(', ') || 'nothing'}; focus on ${there.focus}; scrolled ${there.scrolled}px`;
};

/** Drags across the words, as a hand would, so the page gets every event. */
const select = async (page, selector, words) => {
  const box = await page.evaluate(
    ([selector, words]) => {
      const el = document.querySelector(selector);
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.data.indexOf(words);
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + words.length);
        const rects = [...range.getClientRects()];
        const first = rects[0];
        const last = rects.at(-1);
        return { x1: first.left, y1: (first.top + first.bottom) / 2, x2: last.right, y2: (last.top + last.bottom) / 2 };
      }
      return null;
    },
    [selector, words],
  );
  if (!box) throw new Error(`"${words}" is not on the page`);
  await page.mouse.move(box.x1 + 1, box.y1);
  await page.mouse.down();
  await page.mouse.move(box.x2 - 1, box.y2, { steps: 8 });
  await page.mouse.up();
};

/** What is drawn over the page, read from the page. */
const painted = (page) =>
  page.evaluate(() =>
    [...CSS.highlights].flatMap(([, highlight]) => [...highlight].map((range) => range.toString())),
  );
const paintedIn = (page, selector) =>
  page.evaluate(
    (selector) =>
      [...CSS.highlights].some(([, highlight]) =>
        [...highlight].some((range) => document.querySelector(selector)?.contains(range.startContainer)),
      ),
    selector,
  );
/** The tab that some action opens. */
const opened = async (act) => {
  const [tab] = await Promise.all([context.waitForEvent('page', { timeout: PATIENCE }), act()]);
  return tab;
};
const onScreen = (page, selector) =>
  page.evaluate((selector) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    return !!box && box.top >= 0 && box.bottom <= innerHeight;
  }, selector);
const kept = () =>
  worker.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    return Object.entries(all).flatMap(([key, value]) =>
      key.startsWith('marks:') ? value.map((mark) => ({ key, words: mark.snapshot })) : [],
    );
  });

let failed = 0;
const step = async (name, run) => {
  try {
    await run();
    console.log(`  ok    ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL  ${name}\n        ${error.message.split('\n').join('\n        ')}`);
  }
};
const must = (truth, otherwise) => {
  if (!truth) throw new Error(otherwise);
};

/* ------------------------------------------------------------------ */

console.log(`Kona ${manifest.version}, in Chrome ${host.version()}\n`);

let page;

await step('it registers itself for the sites that were allowed, and no others', async () => {
  const scripts = await until('the scripts to be registered', async () => {
    const found = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
    return found.length >= 2 && found;
  });
  const matches = scripts.flatMap((script) => script.matches).sort();
  must(
    matches.join() === 'https://chatgpt.com/*,https://reading.test/*',
    `registered for ${matches.join(', ')}`,
  );
});

await step('selecting words on an article offers the bar, and a pen keeps them', async () => {
  page = await context.newPage();
  await page.goto(ARTICLE);
  await see(page, 'button', /^Kona/);
  await select(page, '#wanted', SENTENCE);
  await press(page, 'button', 'Yellow');
  await until('the words to be painted', async () => (await painted(page)).includes(SENTENCE));
  must(await paintedIn(page, '#wanted'), 'the first copy of the words was painted, not the one chosen');
});

/** Kona's element, which has a different name on every load. */
const konaHost = () => [...document.documentElement.children].find((each) => each.localName.startsWith('kona-ui'));

await step('the page cannot see into the panel', async () => {
  const found = await page.evaluate(`(${konaHost})()?.shadowRoot === null`);
  must(found, 'there is nothing of Kona on the page, or the page can read and press what is in it');
});

await step('nor can a page that defines the layer before Kona starts, or the moment it appears', async () => {
  const hostilePage = await context.newPage();
  await hostilePage.goto(HOSTILE);
  await see(hostilePage, 'button', /^Kona/);
  const got = await hostilePage.evaluate(`(async () => {
    const host = (${konaHost})();
    const roots = grabbed.filter((each) => typeof each === 'object' && each.shadowRoot).length;
    // All a page can do without a root: press the element itself, and type at it.
    host?.click();
    host?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    await new Promise((done) => setTimeout(done, 400));
    return { host: !!host, name: host?.localName, roots, open: !!host?.shadowRoot };
  })()`);
  must(got.host, 'there is nothing of Kona on the page');
  must(got.roots === 0 && !got.open, 'the page was handed the layer');
  must(got.name !== 'kona-ui', 'the layer has the name a page can know');
  must(!(await named(hostilePage, 'dialog', 'Kona, on this page')), 'the page opened the panel');
  await hostilePage.close();
});

await step('the panel opens from its mark, lists the passage, and Escape inside it closes it', async () => {
  await press(page, 'button', /^Kona, 1 on this page/);
  await see(page, 'dialog', 'Kona, on this page');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await gone(page, 'dialog', 'Kona, on this page');
});

await step('after a reload, with a paragraph added above, it is on the same words', async () => {
  edited = true;
  await page.reload();
  await page.waitForSelector('#new');
  await until('the words to be painted', async () => (await painted(page)).includes(SENTENCE));
  must(await paintedIn(page, '#wanted'), 'it moved to the other copy of the words');
});

await step('pressing it in the panel scrolls there', async () => {
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  must(!(await onScreen(page, '#wanted')), 'it was on screen before anything was pressed');
  await press(page, 'button', /^Kona, 1 on this page/);
  await press(page, 'button', new RegExp(SENTENCE.slice(0, 30)));
  await until('the passage to be on screen', () => onScreen(page, '#wanted'));
  await page.keyboard.press('Escape');
  await gone(page, 'dialog', 'Kona, on this page');
  must(
    await page.evaluate(() => document.activeElement === document.body),
    'the panel was used with a mouse and kept the keyboard',
  );
});

// With the layer closed, the window is told only that Kona was pressed and not
// what in it, and the imitation browser tells it everything.
await step('a note stays open while it is being pressed and written in', async () => {
  const [x, y] = await page.evaluate(() => {
    const [words] = CSS.highlights.get('kona-yellow');
    const [line] = words.getClientRects();
    return [line.x + line.width / 2, line.y + line.height / 2];
  });
  // Each part says where it got to, since this one has failed on GitHub's
  // machines and never on ours, and its log is all there is to go on.
  let doing = 'pressing the words';
  try {
    await page.mouse.click(x, y);
    doing = 'pressing Note on the bar';
    await press(page, 'button', 'Note');
    doing = 'pressing the note';
    await press(page, 'textbox', 'Note');
  } catch (error) {
    throw new Error(`${error.message}\nwhile ${doing}, at ${Math.round(x)},${Math.round(y)}\n${await showing(page)}`);
  }
  await page.keyboard.type('a thought');
  const pad = await see(page, 'textbox', 'Note');
  must(pad.value?.value === 'a thought', `the note says ${JSON.stringify(pad.value?.value)}`);
  await page.keyboard.press('Control+Enter');
  await gone(page, 'textbox', 'Note');
  await until('the note to be saved', async () =>
    JSON.stringify(await worker.evaluate(() => chrome.storage.local.get(null))).includes('a thought'),
  );
});

for (const name of Object.keys(LAYOUTS)) {
  await step(`pressing it in the panel lands on the words where ${name}`, async () => {
    const url = layoutAt(name);
    await worker.evaluate(
      ([url, exact]) =>
        chrome.storage.local.set({
          [`marks:web:${url}`]: [{
            id: `layout-${url}`, site: 'web', pageId: url, pageTitle: 'A layout', url, label: '', color: 'yellow',
            order: 0, snapshot: exact, quote: { exact, prefix: '', suffix: '', start: 0 },
            message: { role: 'assistant', index: 0, fingerprint: 'x' }, createdAt: 1, updatedAt: 1,
          }],
        }),
      [url, KEPT],
    );
    const there = await context.newPage();
    try {
      await there.goto(url);
      await until('the words to be painted', async () => (await painted(there)).includes(KEPT));
      await press(there, 'button', /^Kona, 1 on this page/);
      await press(there, 'button', new RegExp(KEPT.slice(0, 30)));
      // On the screen, and not behind the edge of whatever box holds them.
      await until('the words to be on screen', () =>
        there.evaluate((words) => {
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const at = node.data.indexOf(words);
            if (at < 0) continue;
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + 20);
            const box = range.getClientRects()[0];
            if (!box || box.top < 0 || box.bottom > innerHeight) return false;
            // The words' own element, not a box around them that cuts them off.
            const hit = document.elementFromPoint(box.left + 4, (box.top + box.bottom) / 2);
            return !!hit && node.parentElement.contains(hit);
          }
          return false;
        }, KEPT),
      );
    } finally {
      await there.close();
      // Out of the way of the steps below, which count what is kept.
      await worker.evaluate((url) => chrome.storage.local.remove(`marks:web:${url}`), url);
    }
  });
}

let chatPage;
await step('in a ChatGPT conversation it files under the conversation and comes back', async () => {
  chatPage = await context.newPage();
  await chatPage.goto(CHAT);
  await chatPage.waitForSelector('[data-chatgpt-selection-message-id="a12"]');
  await select(chatPage, '[data-chatgpt-selection-message-id="a12"]', ANSWER);
  await press(chatPage, 'button', 'Yellow');
  await until('the words to be painted', async () => (await painted(chatPage)).includes(ANSWER));
  const where = await until('it to be saved', async () =>
    (await kept()).find((mark) => mark.words === ANSWER),
  );
  must(where.key === 'marks:chatgpt:smoke', `it was filed under ${where.key}`);
  await chatPage.reload();
  await until('the words to be painted again', async () => (await painted(chatPage)).includes(ANSWER));
});

let library;
await step('the library on the web lists both', async () => {
  library = await context.newPage();
  await library.goto(LIBRARY);
  await library.getByText(SENTENCE).first().waitFor({ timeout: PATIENCE });
  await library.getByText(ANSWER).first().waitFor({ timeout: PATIENCE });
});

await step('from the library, a passage opens its page at the words', async () => {
  await page.close();
  page = await opened(() => library.getByText(SENTENCE).first().click({ timeout: PATIENCE }));
  await page.waitForSelector('#wanted');
  await until('the passage to be on screen', () => onScreen(page, '#wanted'));
  must(await paintedIn(page, '#wanted'), 'it is on screen and not painted');
});

await step('and at the words with Kona switched off, which leaves it to the browser', async () => {
  await worker.evaluate(() => chrome.storage.local.set({ paused: true }));
  try {
    const plain = await opened(() => library.getByText(SENTENCE).first().click({ timeout: PATIENCE }));
    await plain.waitForSelector('#wanted');
    await until('the passage to be on screen', () => onScreen(plain, '#wanted'));
    must((await painted(plain)).length === 0, 'Kona was off and painted');
    await plain.close();
  } finally {
    await worker.evaluate(() => chrome.storage.local.set({ paused: false }));
  }
});

await step('and so does one in a chat whose messages arrive late', async () => {
  await chatPage.close();
  chatPage = await opened(() => library.getByText(ANSWER).first().click({ timeout: PATIENCE }));
  await until('the passage to be on screen', () =>
    onScreen(chatPage, '[data-chatgpt-selection-message-id="a12"]'),
  );
});

await step('a backup read back in puts a deleted passage where the panel can see it', async () => {
  await library.getByRole('link', { name: /^Settings/ }).click({ timeout: PATIENCE });
  const [download] = await Promise.all([
    library.waitForEvent('download', { timeout: PATIENCE }),
    library.getByRole('button', { name: 'Download a backup' }).click({ timeout: PATIENCE }),
  ]);
  const backup = join(work, 'backup.json');
  await download.saveAs(backup);
  await worker.evaluate(() => chrome.storage.local.remove('marks:chatgpt:smoke'));
  must((await kept()).length === 1, 'the passage was not taken out to begin with');
  await library.locator('input[type=file]').first().setInputFiles(backup);
  await until('the extension to have it again', async () =>
    (await kept()).some((mark) => mark.key === 'marks:chatgpt:smoke' && mark.words === ANSWER),
  );
});

await step('a folder gets the library the extension holds, once somebody says what it may carry', async () => {
  // The system's folder dialog cannot be pressed from here, so the browser's
  // own private folder answers for it. Everything after that is as it is.
  await library.evaluate(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory();
  });
  const written = () =>
    library.evaluate(async () => {
      const folder = await navigator.storage.getDirectory();
      const file = await folder.getFileHandle('kona-library.json').catch(() => null);
      return file ? (await file.getFile()).text() : null;
    });
  await library.getByRole('button', { name: 'Choose a folder' }).click({ timeout: PATIENCE });
  const everything = library.getByRole('radio', { name: /^Everything/ });
  await everything.waitFor({ timeout: PATIENCE });
  must((await written()) === null, 'it wrote to the folder before anybody had chosen');
  await everything.check();
  await library.getByRole('button', { name: 'Start keeping it in step' }).click({ timeout: PATIENCE });
  const file = await until('the file to be written', written);
  for (const words of [SENTENCE, ANSWER]) must(file.includes(words), `the file does not hold "${words}"`);
});

await step('nothing was asked of the network that a page did not ask for', async () => {
  must(!strays.length, strays.join(', '));
});

await context.close();
rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(failed ? `\n${failed} failed.` : '\nAll of it works.');
process.exit(failed ? 1 : 0);
