import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

/**
 * The service worker itself, run against a network and a cache made here.
 *
 * On Android a share arrives as an address with the words in it. The worker
 * asked the host for that whole address and cached the page under it, so what
 * somebody kept was in a log they do not own and in a second copy on their
 * phone that deleting the highlight did not touch.
 */
const AT = 'https://kona.example/kona/app/';
const script = readFileSync(resolve('app', 'public', 'sw.js'), 'utf8');

const WORDS = 'the private passage';
const SHARE = `${AT}?title=A%20diary&text=${encodeURIComponent(WORDS)}&url=https%3A%2F%2Fx.example%2F`;

interface Asked {
  url: string;
  referrer: string;
  policy: string;
}

let caches_: Map<string, Map<string, Response>>;
let asked: Asked[];
let online: boolean;
let answer: (url: string) => Response;
let handlers: Record<string, (event: unknown) => void>;

const absolute = (at: RequestInfo | URL) =>
  new URL(typeof at === 'string' ? at : at instanceof URL ? at.href : at.url, AT).href;

const cacheStorage = {
  open: async (name: string) => {
    const held = caches_.get(name) ?? new Map<string, Response>();
    caches_.set(name, held);
    return {
      put: async (at: RequestInfo, response: Response) => void held.set(absolute(at), response),
      addAll: async (all: string[]) => {
        for (const each of all) held.set(absolute(each), answer(absolute(each)));
      },
    };
  },
  keys: async () => [...caches_.keys()],
  delete: async (name: string) => caches_.delete(name),
  match: async (at: RequestInfo) => {
    for (const held of caches_.values()) {
      const hit = held.get(absolute(at));
      if (hit) return hit.clone();
    }
    return undefined;
  },
};

/** A request as a worker would see it, which a page cannot make one of itself. */
const seen = (url: string, mode: string, referrer = '') =>
  ({ url, mode, method: 'GET', cache: 'default', referrer, referrerPolicy: '' }) as unknown as Request;

class FakeRequest {
  url: string;
  mode: string;
  method = 'GET';
  referrer: string;
  referrerPolicy: string;
  constructor(from: Request, init: RequestInit = {}) {
    this.url = from.url;
    this.mode = from.mode;
    this.referrer = from.referrer;
    this.referrerPolicy = init.referrerPolicy ?? from.referrerPolicy;
  }
}

async function ask(request: Request): Promise<Response> {
  let answered: Promise<Response> | undefined;
  handlers.fetch!({ request, respondWith: (with_: Promise<Response>) => (answered = with_) });
  const response = await answered!;
  await new Promise((done) => setTimeout(done, 0));
  return response;
}

async function wakeUp(kind: 'install' | 'activate') {
  const waits: Promise<unknown>[] = [];
  handlers[kind]!({ waitUntil: (work: Promise<unknown>) => waits.push(work) });
  await Promise.all(waits);
}

beforeEach(async () => {
  caches_ = new Map();
  asked = [];
  online = true;
  handlers = {};
  answer = (url) => new Response(`the page at ${new URL(url).pathname}`, { status: 200 });
  const self = {
    location: new URL(`${AT}sw.js`),
    addEventListener: (kind: string, listen: (event: unknown) => void) => (handlers[kind] = listen),
    skipWaiting: () => undefined,
    clients: { claim: () => undefined },
  };
  const network = async (at: RequestInfo, init: RequestInit = {}) => {
    if (!online) throw new TypeError('Failed to fetch');
    const request = typeof at === 'string' ? undefined : at;
    asked.push({
      url: absolute(at),
      referrer: request?.referrer ?? '',
      policy: init.referrerPolicy ?? request?.referrerPolicy ?? '',
    });
    return answer(absolute(at));
  };
  new Function('self', 'caches', 'fetch', 'Request', script)(self, cacheStorage, network, FakeRequest);
  await wakeUp('install');
});

const everythingCached = () => [...caches_.values()].flatMap((held) => [...held.keys()]);

describe('something shared into Kona', () => {
  it('is not sent to whoever hosts the page', async () => {
    const response = await ask(seen(SHARE, 'navigate'));
    expect(await response.text()).toContain('/kona/app/');
    expect(asked.map((each) => each.url)).toEqual([AT]);
    expect(JSON.stringify(asked)).not.toContain('private');
  });

  it('is not left in the cache', async () => {
    await ask(seen(SHARE, 'navigate'));
    await ask(seen(`${AT}?text=another%20private%20one`, 'navigate'));
    expect(everythingCached().filter((url) => url.includes('?'))).toEqual([]);
    expect(everythingCached().filter((url) => url === AT)).toHaveLength(1);
  });

  it('does not ride along on what the page loads either', async () => {
    await ask(seen(`${AT}assets/index-abc.js`, 'cors', SHARE));
    expect(asked[0]).toMatchObject({ url: `${AT}assets/index-abc.js`, policy: 'no-referrer' });
  });

  it('still opens with no connection', async () => {
    online = false;
    const response = await ask(seen(SHARE, 'navigate'));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('/kona/app/');
  });

  it('throws away the ones the last worker kept', async () => {
    caches_.set('kona-shell-v2', new Map([[SHARE, new Response('kept')]]));
    await wakeUp('activate');
    expect([...caches_.keys()]).toEqual(['kona-shell-v3']);
    expect(everythingCached().some((url) => url.includes('private'))).toBe(false);
  });
});

describe('the shell', () => {
  it('works with no connection, scripts included, once it has been opened', async () => {
    const part = `${AT}assets/index-abc.js`;
    await ask(seen(AT, 'navigate'));
    await ask(seen(part, 'cors'));
    online = false;
    expect((await ask(seen(AT, 'navigate'))).status).toBe(200);
    expect(await (await ask(seen(part, 'cors'))).text()).toContain('index-abc.js');
  });

  it('never answers a missing script with the page', async () => {
    online = false;
    expect((await ask(seen(`${AT}assets/new.js`, 'cors'))).type).toBe('error');
  });

  it('opens on an address inside the app it has never been on', async () => {
    online = false;
    expect(await (await ask(seen(`${AT}elsewhere`, 'navigate'))).text()).toContain('index.html');
  });

  it('does not keep an answer that was an error', async () => {
    answer = () => new Response('down for a minute', { status: 503 });
    expect((await ask(seen(AT, 'navigate'))).status).toBe(503);
    online = false;
    expect(await (await ask(seen(AT, 'navigate'))).text()).toContain('the page at');
  });

  it('leaves other hosts alone', () => {
    let answered = false;
    handlers.fetch!({
      request: seen('https://elsewhere.example/x', 'cors'),
      respondWith: () => (answered = true),
    });
    expect(answered).toBe(false);
  });
});
