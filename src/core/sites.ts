import type { Mark } from './types';

const SITE_LABELS: Record<string, string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
};

/** What to call the place a highlight came from; unknown sites fall back to their domain. */
export function siteLabel(mark: Pick<Mark, 'site' | 'url'>): string {
  return SITE_LABELS[mark.site] ?? hostnameOf(mark.url);
}

/**
 * Whether two highlights came from the same place. Every ordinary website
 * shares the site id 'web', so that alone would lump all of them together;
 * the label splits them back apart by domain.
 */
export function sameSite(a: Pick<Mark, 'site' | 'url'>, b: Pick<Mark, 'site' | 'url'>): boolean {
  return siteLabel(a) === siteLabel(b);
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Unknown site';
  }
}

/**
 * Which content script runs on which site.
 *
 * 3e: nothing is built in, so none of these are in the manifest and none is
 * granted at install. Kona asks for a site while you are standing on it, and
 * when a site is allowed the background registers the script that knows it.
 * The chat sites are not special, they are simply sites Kona happens to have
 * an adapter for, and until you allow one, Kona cannot read it.
 *
 * Keeping the table here rather than in the background script is what makes it
 * testable: deciding which script owns a host is the part that can quietly go
 * wrong, and when it does ChatGPT silently falls back to the plain-page
 * adapter and stops understanding a conversation.
 */
export interface SiteScript {
  id: string;
  js: string;
  /** Hosts this adapter knows, matched on the registrable end of the name. */
  domains: string[];
}

export const SITE_SCRIPTS: readonly SiteScript[] = [
  {
    id: 'chatgpt',
    js: 'content-scripts/chatgpt.js',
    domains: ['chatgpt.com', 'chat.openai.com'],
  },
  { id: 'claude', js: 'content-scripts/claude.js', domains: ['claude.ai'] },
  { id: 'gemini', js: 'content-scripts/gemini.js', domains: ['gemini.google.com'] },
];

/** Everything else, which is most of the web. */
export const WEB_SCRIPT = { id: 'web-pages', js: 'content-scripts/web.js' } as const;

/** The host out of a match pattern: `https://*.claude.ai/*` is `*.claude.ai`. */
export function hostOfPattern(pattern: string): string {
  const match = /^[a-z*]+:\/\/([^/]+)/i.exec(pattern);
  return (match?.[1] ?? '').replace(/^\*\./, '').toLowerCase();
}

/** Which script owns a host. Falls back to the plain-page one, as the web does. */
export function scriptForHost(host: string): string {
  const clean = host.replace(/^www\./, '').toLowerCase();
  for (const script of SITE_SCRIPTS) {
    if (script.domains.some((domain) => clean === domain || clean.endsWith(`.${domain}`))) {
      return script.id;
    }
  }
  return WEB_SCRIPT.id;
}

/** The file for the script that owns an address, for starting it on an open tab. */
export function scriptFileFor(url: string): string {
  const id = scriptForHost(new URL(url).hostname);
  return (SITE_SCRIPTS.find((each) => each.id === id) ?? WEB_SCRIPT).js;
}

/**
 * Whether a pattern the browser granted covers an address.
 *
 * The popup only ever asks for one exact host, but the browser's own screen
 * can grant every site, or a site and everything under it, and those come
 * back in their own spellings.
 */
export function covers(pattern: string, url: string): boolean {
  let at: URL;
  try {
    at = new URL(url);
  } catch {
    return false;
  }
  const web = at.protocol === 'https:' || at.protocol === 'http:';
  if (pattern === '<all_urls>') return web;
  const parts = /^([a-z*]+):\/\/(\*|(?:\*\.)?[^/*]+)\//i.exec(pattern);
  if (!parts) return false;
  const [, scheme, host] = parts as unknown as [string, string, string];
  if (scheme === '*' ? !web : at.protocol !== `${scheme.toLowerCase()}:`) return false;
  if (host === '*') return true;
  const name = host.replace(/^\*\./, '').replace(/:\d+$/, '').toLowerCase();
  return at.hostname === name || (host.startsWith('*.') && at.hostname.endsWith(`.${name}`));
}

/**
 * The browsers' own stores, where no extension may run whatever was allowed.
 * They are ordinary https addresses, so nothing else tells them apart.
 */
const STORES: readonly [host: string, path: string][] = [
  ['chromewebstore.google.com', '/'],
  ['chrome.google.com', '/webstore'],
  ['addons.mozilla.org', '/'],
  ['microsoftedge.microsoft.com', '/addons'],
];

/** Whether an address is one Kona can be switched on for at all. */
export function canRunOn(url: URL): boolean {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  return !STORES.some(([host, path]) => url.hostname === host && url.pathname.startsWith(path));
}

/** One script, and where it runs, the way the browser wants it registered. */
export interface Registration {
  id: string;
  js: string;
  matches: string[];
  excludeMatches: string[];
}

/**
 * Split the origins the user has allowed among the scripts that handle them.
 *
 * Only scripts with something to do come back, so a person who has allowed
 * three ordinary websites and no chat site has exactly one script registered.
 *
 * A browser can also grant every site at once, or everything under google.com,
 * and then the chats are in there without being named. Each gets the script
 * that knows it, and the ordinary-page one is told to stay out of them: left
 * to both, a chat would be read as a web page and its highlights lost to it.
 *
 * `never` is Kona's own library, which a grant of every site covers too.
 */
export function scriptsForOrigins(
  origins: readonly string[],
  never: readonly string[] = [],
): Registration[] {
  const byId = new Map<string, string[]>();
  const add = (id: string, pattern: string) => {
    const had = byId.get(id) ?? [];
    if (!had.includes(pattern)) byId.set(id, [...had, pattern]);
  };
  const keptOut: string[] = [];
  for (const origin of origins) {
    const owner = scriptForHost(hostOfPattern(origin));
    add(owner, origin);
    if (owner !== WEB_SCRIPT.id) continue;
    for (const script of SITE_SCRIPTS) {
      for (const domain of script.domains) {
        if (!['https:', 'http:'].some((scheme) => covers(origin, `${scheme}//${domain}/`))) continue;
        const scheme = /^(https?):/i.exec(origin)?.[1] ?? '*';
        const inside = `${scheme}://*.${domain}/*`;
        add(script.id, inside);
        keptOut.push(inside);
      }
    }
  }
  const own = never.filter((page) => origins.some((origin) => covers(origin, page.replace('*', ''))));
  return [...SITE_SCRIPTS, WEB_SCRIPT]
    .filter((script) => byId.has(script.id))
    .map((script) => ({
      id: script.id,
      js: script.js,
      matches: byId.get(script.id)!,
      excludeMatches:
        script.id === WEB_SCRIPT.id ? [...new Set([...keptOut, ...own])] : [],
    }));
}
