import { describe, expect, it } from 'vitest';
import {
  canRunOn,
  covers,
  hostOfPattern,
  sameSite,
  scriptForHost,
  scriptsForOrigins,
  siteLabel,
} from '../src/core/sites';

const web = (url: string) => ({ site: 'web' as const, url });

describe('siteLabel', () => {
  it('names the chat sites', () => {
    expect(siteLabel({ site: 'chatgpt', url: 'https://chatgpt.com/c/1' })).toBe('ChatGPT');
  });

  it('falls back to the domain, without www', () => {
    expect(siteLabel(web('https://www.example.com/post'))).toBe('example.com');
  });

  it('survives a url it cannot parse', () => {
    expect(siteLabel(web('not a url'))).toBe('Unknown site');
  });
});

describe('sameSite', () => {
  it('keeps two ordinary sites apart, though both are stored as web', () => {
    const jarvis = web('https://jarvis.example.com/');
    const news = web('https://news.example.org/');
    expect(sameSite(jarvis, news)).toBe(false);
  });

  it('matches two pages of the same ordinary site', () => {
    const one = web('https://jarvis.example.com/a');
    const two = web('https://jarvis.example.com/b');
    expect(sameSite(one, two)).toBe(true);
  });

  it('ignores www on one side only', () => {
    expect(sameSite(web('https://www.example.com/a'), web('https://example.com/b'))).toBe(true);
  });

  it('holds a chat site together across the domains it answers on', () => {
    const a = { site: 'chatgpt' as const, url: 'https://chatgpt.com/c/1' };
    const b = { site: 'chatgpt' as const, url: 'https://chat.openai.com/c/2' };
    expect(sameSite(a, b)).toBe(true);
  });

  it('does not confuse a chat site with an ordinary page on its domain', () => {
    const chat = { site: 'chatgpt' as const, url: 'https://chatgpt.com/c/1' };
    expect(sameSite(chat, web('https://chatgpt.com/pricing'))).toBe(false);
  });
});

describe('which script runs on which site', () => {
  it('takes the host out of a match pattern', () => {
    expect(hostOfPattern('https://*.claude.ai/*')).toBe('claude.ai');
    expect(hostOfPattern('https://gemini.google.com/*')).toBe('gemini.google.com');
    expect(hostOfPattern('*://*.example.co.uk/*')).toBe('example.co.uk');
  });

  it('gives each chat site the adapter that knows it', () => {
    // The quiet failure this exists to stop: ChatGPT falling back to the
    // plain-page adapter still highlights, and stops understanding a
    // conversation, and nothing says so.
    expect(scriptForHost('chatgpt.com')).toBe('chatgpt');
    expect(scriptForHost('chat.openai.com')).toBe('chatgpt');
    expect(scriptForHost('claude.ai')).toBe('claude');
    expect(scriptForHost('gemini.google.com')).toBe('gemini');
  });

  it('covers the subdomains those sites actually use', () => {
    expect(scriptForHost('www.chatgpt.com')).toBe('chatgpt');
    expect(scriptForHost('app.claude.ai')).toBe('claude');
  });

  it('gives everything else the plain-page one, which is most of the web', () => {
    expect(scriptForHost('example.org')).toBe('web-pages');
    expect(scriptForHost('news.ycombinator.com')).toBe('web-pages');
  });

  it('is not fooled by a host that merely ends in the right letters', () => {
    // notclaude.ai is not claude.ai, and a suffix test without the dot would
    // hand somebody else's site to Kona's Claude adapter.
    expect(scriptForHost('notclaude.ai')).toBe('web-pages');
    expect(scriptForHost('chatgpt.com.evil.test')).toBe('web-pages');
  });

  it('registers one script per kind, with the origins that need it', () => {
    const scripts = scriptsForOrigins([
      'https://chatgpt.com/*',
      'https://example.org/*',
      'https://claude.ai/*',
      'https://news.example/*',
    ]);
    expect(scripts.map((each) => each.id)).toEqual(['chatgpt', 'claude', 'web-pages']);
    expect(scripts.find((each) => each.id === 'web-pages')?.matches).toEqual([
      'https://example.org/*',
      'https://news.example/*',
    ]);
  });

  it('gives each chat the script that knows it, where a wider grant covers it', () => {
    const scripts = scriptsForOrigins(['https://*.google.com/*', 'https://example.org/*'], ['https://own.example/*']);
    expect(scripts).toEqual([
      expect.objectContaining({ id: 'gemini', matches: ['https://*.gemini.google.com/*'], excludeMatches: [] }),
      expect.objectContaining({
        id: 'web-pages',
        matches: ['https://*.google.com/*', 'https://example.org/*'],
        excludeMatches: ['https://*.gemini.google.com/*'],
      }),
    ]);
  });

  it.each(['*://*/*', '<all_urls>', 'https://*/*'])('keeps every chat out of the ordinary script under %s', (every) => {
    const scripts = scriptsForOrigins([every], ['https://own.example/*']);
    expect(scripts.map((each) => each.id)).toEqual(['chatgpt', 'claude', 'gemini', 'web-pages']);
    const web = scripts.at(-1)!;
    expect(web.excludeMatches).toEqual([...scripts.slice(0, 3).flatMap((each) => each.matches), 'https://own.example/*']);
  });

  it('registers nothing at all when nothing is allowed', () => {
    // Which is a fresh install: 3e means Kona arrives able to read nothing.
    expect(scriptsForOrigins([])).toEqual([]);
  });
});

describe('where Kona can be switched on', () => {
  it.each([
    ['https://example.com/post', true],
    ['http://localhost:3000/', true],
    ['https://chrome.google.com/something', true],
    ['https://chromewebstore.google.com/detail/x', false],
    ['https://chrome.google.com/webstore/detail/x', false],
    ['https://addons.mozilla.org/firefox/', false],
    ['https://microsoftedge.microsoft.com/addons/x', false],
    ['chrome://extensions/', false],
  ])('%s: %s', (url, expected) => {
    expect(canRunOn(new URL(url))).toBe(expected);
  });
});

describe('whether a granted pattern covers an address', () => {
  it.each([
    ['https://example.com/*', 'https://example.com/post', true],
    ['https://example.com/*', 'http://example.com/post', false],
    ['https://example.com/*', 'https://www.example.com/', false],
    ['https://*.claude.ai/*', 'https://claude.ai/chat/1', true],
    ['https://*.claude.ai/*', 'https://notclaude.ai/', false],
    ['*://*/*', 'https://anything.example/', true],
    ['*://*/*', 'chrome://extensions/', false],
    ['<all_urls>', 'http://localhost:3000/', true],
    ['https://example.com/*', 'not an address', false],
  ])('%s and %s', (pattern, url, expected) => {
    expect(covers(pattern, url)).toBe(expected);
  });
});
