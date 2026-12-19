import { describe, expect, it } from 'vitest';
import { describeLanding, hasWord, readableText, wordsIn } from '../src/core/fragment';
import { linkToMark } from '../src/core/link';
import { describeQuote } from '../src/core/quote';
import { buildTextIndex, rangeFromSpan, spanFromRange } from '../src/core/textIndex';
import type { Mark } from '../src/core/types';

/**
 * Links, made the way a page makes them: from a range in some markup, through
 * the same three functions the extension calls.
 *
 * What a browser does with each of these was found out by opening them in one.
 * What is here holds the answers still.
 */

const article = (html: string): Element => {
  document.body.innerHTML = `<header>Site name <button>Menu</button></header><main>${html}</main>`;
  return document.querySelector('main')!;
};

/** The range over some words, given as the index runs them together. */
function over(root: Element, exact: string, occurrence = 0): Range {
  const index = buildTextIndex(root);
  let start = -1;
  for (let i = 0; i <= occurrence; i++) start = index.text.indexOf(exact, start + 1);
  if (start === -1) throw new Error(`Not on the page: ${exact}`);
  return rangeFromSpan(index, { start, end: start + exact.length })!;
}

function kept(root: Element, range: Range, url = 'https://example.com/post'): Mark {
  const index = buildTextIndex(root);
  const quote = describeQuote(index.text, spanFromRange(index, range)!);
  return {
    id: 'a',
    site: 'web',
    pageId: 'c',
    pageTitle: 'An article',
    url,
    quote: { ...quote, landing: describeLanding(range, root) },
    label: '',
    color: 'yellow',
    snapshot: quote.exact,
    createdAt: 0,
    updatedAt: 0,
  };
}

const said = (link: string) => decodeURIComponent(link.split(':~:text=')[1] ?? '');
const aims = (root: Element, exact: string, occurrence = 0) =>
  said(linkToMark(kept(root, over(root, exact, occurrence))));
const withoutLanding = (root: Element, exact: string, occurrence = 0) => {
  const mark = kept(root, over(root, exact, occurrence));
  delete mark.quote!.landing;
  return mark;
};
/** The same highlight from before Kona worked any of this out. */
const aimedBefore = (root: Element, exact: string, occurrence = 0) => {
  const mark = kept(root, over(root, exact, occurrence));
  delete mark.quote!.landing;
  return said(linkToMark(mark));
};

describe('a link to words on the page', () => {
  it('is the words, with nothing around them that could stop matching', () => {
    const root = article('<p>The glass was still soft when they lifted it out of the sand.</p>');
    expect(aims(root, 'was still soft when they lifted')).toBe('was still soft when they lifted');
  });

  it('takes whole words where the drag took half of one', () => {
    const root = article('<p>The glass was still soft when they lifted it out of the sand.</p>');
    expect(aims(root, 'ill soft when they lif')).toBe('still soft when they lifted');
  });

  it('crosses code, emphasis and a link in the middle of a sentence', () => {
    const root = article(
      '<p>Then run <code>docker compose <em>up</em> -d</code> from <a href="#">the project</a> folder.</p>',
    );
    expect(aims(root, 'run docker compose up -d from the project')).toBe(
      'run docker compose up -d from the project',
    );
  });

  it('reads a word that is styled in two pieces as one', () => {
    const root = article('<p>He called it <b>un</b>believable and would not be moved.</p>');
    expect(aims(root, 'believable and would')).toBe('unbelievable and would');
  });

  it('addresses a long sentence by its first and last words', () => {
    const root = article(
      '<p>One of the brothers sold his share in the mill and went back to the boats on the coast.</p>',
    );
    expect(aims(root, buildTextIndex(root).text)).toBe(
      'One of the brothers sold his,to the boats on the coast.',
    );
  });

  it('closes on the right copy of its last words', () => {
    const root = article(
      '<p>We said we would go there by the end of the week, and that by the end of the week it would be done, all of it, by the end of the week.</p>',
    );
    const text = buildTextIndex(root).text;
    const { end } = describeLanding(over(root, text), root)!;
    expect(end).toContain('by the end of the week.');
    expect(text.indexOf(end!)).toBe(text.lastIndexOf(end!));
  });
});

describe('a link to words in more than one block', () => {
  it('starts in the first and ends in the last', () => {
    const root = article('<p>The lease ends in March.</p><p>Nobody has offered to renew it.</p>');
    expect(aims(root, 'ends in March.Nobody has offered')).toBe('ends in March.,Nobody has offered');
  });

  it('works for the items of a list', () => {
    const root = article(
      '<ul><li>Warm the milk gently</li><li>Whisk in the sugar</li><li>Rest it overnight</li></ul>',
    );
    expect(aims(root, 'Warm the milk gentlyWhisk in the sugarRest it overnight')).toBe(
      'Warm the milk gently,Rest it overnight',
    );
  });

  it('works for the cells of a table', () => {
    const root = article(
      '<table><tbody><tr><td>Adults</td><td>500 mg</td><td>every eight hours</td></tr></tbody></table>',
    );
    expect(aims(root, 'Adults500 mgevery eight hours')).toBe('Adults,every eight hours');
  });

  it('works for lines that end in a break', () => {
    const root = article('<p>12 Harbour Street<br>Second floor<br>Ring twice</p>');
    expect(aims(root, 'Harbour StreetSecond floorRing twice')).toBe('Harbour Street,Ring twice');
  });

  it('works for lines of code', () => {
    const root = article('<pre><code>const a = 1;\nconst b = a + 1;\n\nreturn a * b;</code></pre>');
    expect(aims(root, 'const b = a + 1;\n\nreturn a * b;')).toBe('const b = a + 1;,return a * b;');
  });

  it('is not thrown by a button or a hidden mark in between', () => {
    const root = article(
      '<p>The lease ends in March<sup aria-hidden="true">i</sup>.</p>' +
        '<button>Copy</button><p>Nobody has offered to renew it.</p>',
    );
    const words = aims(root, 'lease ends in March.Nobody has offered');
    expect(words).toMatch(/^lease ends in March/);
    expect(words).toMatch(/,Nobody has offered$/);
    expect(words).not.toContain('Copy');
  });
});

describe('a link to words that are on the page twice', () => {
  const twice =
    '<p>In staging we ran the migration and it took a minute.</p>' +
    '<p>In production we ran the migration and it took a day.</p>';

  it('carries as little of what is around them as will do', () => {
    const root = article(twice);
    expect(aims(root, 'we ran the migration', 1)).toBe('production-,we ran the migration');
  });

  it('looks after them when there is nothing before them', () => {
    const root = article('<p>Run the tests first.</p><p>Run the tests again.</p>');
    expect(aims(root, 'Run the tests', 1)).toBe('Run the tests,-again');
  });

  it('counts the words in the menu, since the browser does', () => {
    const root = article('<p>Open the Menu and choose a size.</p>');
    expect(aims(root, 'Menu')).toBe('the-,Menu');
  });

  it('looks to the block beside it only when its own has nothing else in it', () => {
    const root = article(
      '<ul><li>Serves four</li><li>Vegan</li></ul><ul><li>Serves six</li><li>Vegan</li></ul>',
    );
    expect(aims(root, 'Vegan', 1)).toBe('six-,Vegan');
    const first = article('<p>Vegan</p><p>Serves six</p><p>Vegan</p><p>Serves two</p>');
    expect(aims(first, 'Vegan')).toBe('name-,Vegan'.replace('name', 'Menu'));
  });

  it('never takes context from over an edge the passage does not reach', () => {
    const root = article('<p>Serves four</p><p>Yes, (vegan)</p><p>Serves six</p><p>Yes, (vegan)</p>');
    expect(aims(root, 'vegan')).toBe('vegan');
    // Nothing tells the second from the first, and the first is where it would go.
    const link = linkToMark(kept(root, over(root, 'vegan', 1)));
    expect(link).toBe('https://example.com/post');
  });

  it('begins a block further down when the first is said all over the page', () => {
    const part = (name: string) =>
      `<h3>Examples</h3><button>Copy</button><h3>Examples</h3><p>${name} has been burnt for a long time.</p>`;
    const root = article(part('Coal') + part('Peat'));
    expect(aims(root, 'ExamplesPeat has been burnt')).toBe('Peat has been burnt');
  });

  it('begins at the line of code that is not in the snippet before', () => {
    const code = (last: string) =>
      `<div>js</div><pre>function show(help) {\n  box.textContent = help;\n}\n\nfunction setup() {\n  const all = [];\n  ${last}\n}</pre>`;
    const root = article(code('show(all[0].help);') + code('all.forEach((one) => show(one.help));'));
    const second = root.querySelectorAll('pre')[1]!;
    const range = document.createRange();
    range.selectNodeContents(second);
    expect(said(linkToMark(kept(root, range)))).toMatch(/^all\.forEach\(\(one\)/);
  });

  it('knows that context matches across an edge and within a line alike', () => {
    // Asked for *No Content* after *204*, a browser stops in the list on top.
    const root = article(
      '<ul><li>15.3.4. 203 Changed</li><li>15.3.5. 204 No Content</li></ul>' +
        '<table><tr><td>204</td><td>No Content</td><td>See below</td></tr></table>',
    );
    expect(aims(root, 'No Content', 1)).toBe('No Content,-See');
  });

  it('does not count half a word as another copy', () => {
    const root = article('<p>Beyond the gate it will be dark.</p>');
    expect(aims(root, 'be')).toBe('be');
  });
});

describe('a link to words in other alphabets', () => {
  it('takes whole words of Japanese, which has no spaces', () => {
    const root = article('<p>私は昨日、東京で友人に会いました。とても楽しかったです。</p>');
    const words = aims(root, 'ても楽しかったで');
    expect(words).toBe('とても楽しかったです');
  });

  it('takes whole words of Chinese', () => {
    const root = article('<p>人工智能正在改变我们的生活方式。许多公司已经开始使用这种技术。</p>');
    const all = wordsIn('许多公司已经开始使用这种技术');
    expect(all.length).toBeGreaterThan(2);
    expect(aims(root, '许多公司已经开始使用这种技术。')).toContain('许多公司');
  });

  it('leaves Arabic the way it is written', () => {
    const root = article('<p dir="rtl">اللغة العربية هي أكثر اللغات السامية تحدثا وهي لغة جميلة.</p>');
    expect(aims(root, 'أكثر اللغات السامية تحدثا')).toBe('أكثر اللغات السامية تحدثا');
  });

  it('knows a word when it sees one', () => {
    expect(hasWord('…, ')).toBe(false);
    expect(hasWord('技')).toBe(true);
  });
});

describe('a highlight from before landings were worked out', () => {
  it('carries no context, since it was cut in the middle of a word', () => {
    const root = article(
      '<p>The committee had published its report on a Monday, which nobody had expected of it.</p>',
    );
    expect(aimedBefore(root, 'published its report')).toBe('published its report');
  });

  it('carries whole words when it is only a word itself', () => {
    // The first *report* on this page is not the one that was kept.
    const root = article(
      '<p>They report every week.</p>' +
        '<p>The committee had published its report on a Monday, which nobody expected.</p>',
    );
    expect(aimedBefore(root, 'report', 1)).toBe(
      'committee had published its-,report,-on a Monday, which nobody',
    );
  });

  it('goes by its own words, however they were run together, and the words beside them when they are few', () => {
    const root = article('<ul><li>Warm the milk</li><li>Whisk in the sugar</li><li>Rest it</li></ul>');
    // A browser takes context from the block beside, as long as it does not run over an edge itself.
    expect(aimedBefore(root, 'Whisk in the sugar')).toBe('Warm the milk-,Whisk in the sugar,-Rest it');
    const long = article('<ul><li>Warm the milk</li><li>Whisk in the caster sugar until it dissolves</li></ul>');
    // *milkWhisk* is one word to anything that counts them, so it may be half of one.
    expect(aimedBefore(long, 'Whisk in the caster sugar until it dissolves')).toBe(
      'in the caster sugar until it dissolves',
    );
  });

  it('takes them from the next line only when its own has none', () => {
    // *Fuel* is in the list of contents too, and that one comes first.
    const root = article(
      '<ul><li>Fuel</li>\n<li>Uses</li></ul>\n<h2>Fuel</h2>\n<p>Coal is old.</p>\n<p>Peat is wet.</p>',
    );
    expect(aimedBefore(root, 'Peat')).toBe('Peat,-is wet');
    expect(aimedBefore(root, 'Fuel', 1)).toBe('Fuel,-Coal is old');
    const last = article('<p>Serves</p>\n<p>Four</p>');
    expect(aimedBefore(last, 'Four')).toBe('Serves-,Four');
  });

  it('leaves out the sign that links to a paragraph, which is not drawn either', () => {
    const root = article('<p>Appending data to the existing list.<a href="#s2">¶</a></p><p>←<b>LUCA</b></p>');
    expect(aimedBefore(root, 'Appending data to the existing list.¶')).toBe(
      'Appending data to the existing list.',
    );
    expect(aimedBefore(root, '←LUCA')).toBe('LUCA');
  });

  it('leaves out a bullet or an arrow in front, which may not be drawn as text', () => {
    const root = article('<ol><li>↑ Harler, Tea production, 2014.</li>\n<li>↑ Mair and Hoh, 2009.</li></ol>');
    expect(aimedBefore(root, '↑ Harler, Tea production, 2014.\n↑ Mair and Hoh, 2009.')).toBe(
      'Harler, Tea production, 2014.,Mair and Hoh, 2009.',
    );
  });

  it('drops half a word at either end', () => {
    const root = article('<p>The glass was still soft when they lifted it out of the sand.</p>');
    // *soft when they* on its own is on many a page, and the first is not this one.
    // *still* may be a word cut in two or two blocks run together, so it cannot
    // tell them apart, and the link opens the page instead.
    expect(aimedBefore(root, 'ill soft when they lif')).toBe('');
    expect(aimedBefore(root, 'as still soft when they lif')).toBe('still soft when they');
    expect(aimedBefore(root, 'was still soft when they lifted it ou')).toBe('was still soft when they lifted it');
  });

  it('starts on its first line and ends on its last', () => {
    const root = article('<p>The lease ends in March.</p>\n  <p>Nobody has offered to renew it.</p>');
    expect(aimedBefore(root, 'The lease ends in March.\n  Nobody has offered')).toBe(
      'The lease ends in March.,Nobody has offered',
    );
  });

  it('sees two paragraphs that were run together', () => {
    const root = article('<p>The lease ends in March.</p><p>Nobody has offered to renew it.</p>');
    expect(aimedBefore(root, 'The lease ends in March.Nobody has offered')).toBe(
      'The lease ends in March.,Nobody has offered',
    );
  });

  it('does not break a sentence where the page’s source was wrapped', () => {
    const root = article('<p>They lifted it out\nof the sand with two\nlong irons.</p>');
    expect(aimedBefore(root, 'out\nof the')).toBe('They lifted it-,out of the,-sand with two');
    expect(aimedBefore(root, 'lifted it out\nof the sand with two')).toBe('They-,lifted it out,of the sand with two');
  });

  it('steers an opening that is common with the words before it, or does not aim at all', () => {
    // The first *204* on the page is in the list at the top, not in this row.
    const table = article(
      '<p>Codes 200, 204 and 206 are described below.</p>' +
        '<table><tr><td>200</td>\n<td>OK</td>\n<td>15.3.1</td></tr>\n' +
        '<tr><td>204</td>\n<td>No Content</td>\n<td>15.3.5</td></tr></table>',
    );
    expect(aimedBefore(table, '204\nNo Content\n15.3.5')).toBe('15.3.1-,204,15.3.5');
    // With nothing before it to go by, a link to words would be a guess.
    const bare = article('<p>204</p>\n<p>No Content</p>\n<p>15.3.5</p>\n<p>Code 204 is described here.</p>');
    expect(linkToMark(withoutLanding(bare, '204\nNo Content\n15.3.5'))).toBe('https://example.com/post');
  });

  it('steers a line of code by the line above it, brackets and all', () => {
    const root = article(
      '<pre>def scope_test():\n    def do_local():\n        spam = "local spam"\n\n    def do_global():\n        global spam\n</pre>' +
        '<p>Here spam = "local spam" is said again.</p>',
    );
    expect(aimedBefore(root, 'spam = "local spam"')).toBe('def do_local():-,spam = "local spam');
  });

  it('opens with enough words that it does not open another paragraph as well', () => {
    const root = article(
      '<p>When sent by a server in a response, Accept provides information about which media types are preferred.</p>' +
        '<p>When sent by a server in a response, Accept-Encoding provides information about which content codings are preferred in the content of a subsequent request to the same resource.</p>',
    );
    const text =
      'When sent by a server in a response, Accept-Encoding provides information about which content codings are preferred in the content of a subsequent request';
    expect(aimedBefore(root, text)).toMatch(/^When sent by a server in a response, Accept-Encoding/);
  });

  it('never stops an opening inside a word joined by a sign', () => {
    const root = article(
      '<p>A recipient MUST ignore the If-Unmodified-Since header field if the resource does not have a current representation that the origin server can match against.</p>',
    );
    const text =
      'A recipient MUST ignore the If-Unmodified-Since header field if the resource does not have a current representation that the origin server';
    expect(aimedBefore(root, text)).toMatch(/^A recipient MUST ignore the If-Unmodified-Since header field,/);
  });

  it('never goes by a word or two on a line of their own', () => {
    // The browser goes to the first place it finds, and *arguments.* is all
    // over a page about arguments. The next line is in the passage as well.
    const root = article(
      '<p>These are default arguments.\nThere are three forms, which can be combined\nas you like.</p>',
    );
    const text = 'arguments.\nThere are three forms, which can be combined\nas you';
    expect(aimedBefore(root, text)).toBe('There are three forms, which can be combined');
  });
});

describe('the address a link is added to', () => {
  const root = () => article('<p>The glass was still soft when they lifted it out of the sand.</p>');
  const at = (url: string) => {
    const main = root();
    return linkToMark(kept(main, over(main, 'still soft'), url));
  };

  it('keeps a route that lives after the hash', () => {
    expect(at('https://example.com/app#/route/9')).toBe(
      'https://example.com/app#/route/9:~:text=still%20soft',
    );
  });

  it('keeps an anchor, which is where the browser goes if the words have gone', () => {
    expect(at('https://example.com/post#history')).toBe(
      'https://example.com/post#history:~:text=still%20soft',
    );
  });

  it('drops an older landing and Kona’s own', () => {
    expect(at('https://example.com/post#:~:text=something%20else')).toBe(
      'https://example.com/post#:~:text=still%20soft',
    );
    expect(at('https://example.com/post#top:~:text=something%20else')).toBe(
      'https://example.com/post#top:~:text=still%20soft',
    );
    expect(at('https://example.com/post#bookmark=abc')).toBe(
      'https://example.com/post#:~:text=still%20soft',
    );
  });
});

describe('a landing that came from somebody else’s file', () => {
  const base = () => {
    const root = article('<p>The glass was still soft when they lifted it.</p>');
    return kept(root, over(root, 'glass was still soft'));
  };

  it('is not used where it is not words', () => {
    for (const landing of [{}, { start: 7 }, { start: '  ' }, 'start', null, []]) {
      const mark = base();
      mark.quote!.landing = landing as never;
      expect(said(linkToMark(mark))).toBe('glass was still soft');
    }
  });

  it('cannot add anything to the address but words to look for', () => {
    const mark = base();
    mark.quote!.landing = { start: 'a&text=b,c-,d', end: 'e#f\ud800' };
    expect(linkToMark(mark)).toBe(
      'https://example.com/post#:~:text=a%26text%3Db%2Cc%2D%2Cd,e%23f',
    );
  });
});

describe('a picture', () => {
  const picture = (snapshot: string): Mark => ({
    ...kept(article('<p>x y z</p>'), over(document.querySelector('main')!, 'y')),
    quote: undefined,
    image: { src: 'https://example.com/a.png', index: 0, width: 10, height: 10, kept: false },
    snapshot,
  });

  it('is aimed at by the opening of its caption', () => {
    expect(said(linkToMark(picture('A cup of green tea on a wooden table, photographed from ab')))).toBe(
      'A cup of green tea on',
    );
  });

  it('opens the page rather than the first place a single word is said', () => {
    expect(linkToMark(picture('Coffee'))).toBe('https://example.com/post');
  });
});

describe('readableText', () => {
  it('puts a space where a block or a cell ends', () => {
    const root = article(
      '<table><tbody><tr><td>Adults</td><td>500 mg</td><td>every eight hours</td></tr></tbody></table>',
    );
    const range = over(root, 'Adults500 mgevery eight hours');
    expect(readableText(range, root)).toBe('Adults 500 mg every eight hours');
  });

  it('puts one where a line breaks', () => {
    const root = article('<p>12 Harbour Street<br>Second floor</p><p>Ring twice</p>');
    expect(readableText(over(root, 'StreetSecond floorRing'), root)).toBe('Street Second floor Ring');
  });

  it('puts none inside a word that is styled in two pieces', () => {
    const root = article('<p>He called it <b>un</b>believable, <i>twice</i>.</p>');
    expect(readableText(over(root, 'unbelievable, twice.'), root)).toBe('unbelievable, twice.');
  });

  it('leaves out what the index leaves out', () => {
    const root = article('<p>Before it.</p><pre><button>Copy code</button><code>npm ci</code></pre>');
    expect(readableText(over(root, 'it.npm ci'), root)).toBe('it. npm ci');
  });

  it('does not change what is kept to find the passage by', () => {
    const root = article('<ul><li>One thing</li><li>Another</li></ul>');
    const mark = kept(root, over(root, 'One thingAnother'));
    expect(mark.quote!.exact).toBe('One thingAnother');
  });
});
