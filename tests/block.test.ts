import { describe, expect, it } from 'vitest';
import { blockAt, rangeOverBlock, rangeOverBlocks } from '../src/core/block';

/**
 * Taking a paragraph whole.
 *
 * The cases that matter are the boundaries. A browser's own triple-click
 * already selects a paragraph and ends the range past the closing tag, so the
 * stored quote carries the indentation between two blocks in the markup.
 * Nothing a reader sees is any the worse for it: `collapseQuote` trims before
 * it matches, and the snapshot the library shows is collapsed too. What it
 * costs is the literal match, which a quote with page indentation in it fails
 * on a copy of the page wrapped differently. These assert the trimming that
 * triple-click does not do, and the run that it cannot do at all.
 */
function page(html: string): HTMLElement {
  const root = document.createElement('article');
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

describe('the paragraph under the pointer', () => {
  it('is the block the node sits in', () => {
    const root = page('<p id="one">First.</p><p id="two">Second.</p>');
    const two = root.querySelector('#two')!;
    expect(blockAt(two.firstChild, root)?.id).toBe('two');
  });

  it('is found from a node nested inside it', () => {
    const root = page('<p id="one">A <em><strong id="deep">buried</strong></em> word.</p>');
    expect(blockAt(root.querySelector('#deep')!.firstChild, root)?.id).toBe('one');
  });

  it('is the nearest one, so a list item beats the list', () => {
    const root = page('<ul><li id="a">One</li><li id="b">Two</li></ul>');
    expect(blockAt(root.querySelector('#b')!.firstChild, root)?.id).toBe('b');
  });

  it('is nothing where the node is not in a block of prose', () => {
    // A div is deliberately not a block here: on a modern page one of them
    // wraps the whole article, and taking it whole would keep the page.
    const root = page('<div id="wrap">Loose text</div>');
    expect(blockAt(root.querySelector('#wrap')!.firstChild, root)).toBeNull();
  });

  it('is nothing for a node outside the message', () => {
    const root = page('<p>Inside.</p>');
    const outside = document.createElement('p');
    outside.textContent = 'Elsewhere.';
    document.body.append(outside);
    expect(blockAt(outside.firstChild, root)).toBeNull();
  });

  it('does not escape the message to a paragraph wrapping it', () => {
    // `closest` walks the whole way up, so the root has to be the limit.
    const outer = page('<blockquote id="outer"><span id="inner">Quoted</span></blockquote>');
    const root = outer.querySelector('#inner')!;
    expect(blockAt(root.firstChild, root)).toBeNull();
  });

  it('is nothing for nothing', () => {
    expect(blockAt(null, page('<p>Here.</p>'))).toBeNull();
  });
});

describe('the range over a paragraph', () => {
  it('starts and ends on a word, not on the whitespace around it', () => {
    const root = page('<p id="one">\n      Words with room around them.\n    </p>');
    const range = rangeOverBlock(root.querySelector('#one')!)!;
    expect(range.toString()).toBe('Words with room around them.');
  });

  it('reaches across the elements inside the paragraph', () => {
    const root = page('<p id="one">A <em>whole</em> <strong>paragraph</strong>.</p>');
    expect(rangeOverBlock(root.querySelector('#one')!)!.toString()).toBe('A whole paragraph.');
  });

  it('ends on the last word even where empty markup follows it', () => {
    const root = page('<p id="one">The end.<em>   </em><span></span></p>');
    expect(rangeOverBlock(root.querySelector('#one')!)!.toString()).toBe('The end.');
  });

  it('keeps the spaces inside the passage, and only trims the edges', () => {
    const root = page('<p id="one">  one  two  </p>');
    expect(rangeOverBlock(root.querySelector('#one')!)!.toString()).toBe('one  two');
  });

  it('is nothing for a paragraph with no words in it', () => {
    const root = page('<p id="one"><img alt=""></p>');
    expect(rangeOverBlock(root.querySelector('#one')!)).toBeNull();
  });

  it('is nothing for a paragraph that is only whitespace', () => {
    const root = page('<p id="one">\n   \n  </p>');
    expect(rangeOverBlock(root.querySelector('#one')!)).toBeNull();
  });
});

describe('the range over a run of paragraphs', () => {
  it('is one paragraph where both ends are the same one', () => {
    const root = page('<p id="one">Just this.</p><p id="two">Not this.</p>');
    const one = root.querySelector('#one')!;
    expect(rangeOverBlocks(one, one)!.toString()).toBe('Just this.');
  });

  it('reaches from the first through the second', () => {
    const root = page('<p id="one">\n  First.\n</p>\n<p id="two">\n  Second.\n</p>');
    const range = rangeOverBlocks(root.querySelector('#one')!, root.querySelector('#two')!)!;
    expect(range.toString().startsWith('First.')).toBe(true);
    expect(range.toString().endsWith('Second.')).toBe(true);
    // The markup between the two blocks comes with it, and collapses to the
    // one space the snapshot and the matcher both work in.
    expect(range.toString().replace(/\s+/g, ' ')).toBe('First. Second.');
  });

  it('reads the same clicked bottom to top as top to bottom', () => {
    const root = page('<p id="one">First.</p><p id="two">Second.</p>');
    const one = root.querySelector('#one')!;
    const two = root.querySelector('#two')!;
    expect(rangeOverBlocks(two, one)!.toString()).toBe(rangeOverBlocks(one, two)!.toString());
  });

  it('takes what sits between the two ends', () => {
    const root = page('<p id="a">One.</p><p>Two.</p><ul><li>Three.</li></ul><p id="b">Four.</p>');
    const text = rangeOverBlocks(root.querySelector('#a')!, root.querySelector('#b')!)!.toString();
    expect(text).toContain('Two.');
    expect(text).toContain('Three.');
  });

  it('still trims the far ends of the run', () => {
    const root = page('<p id="one">\n   First.   </p><p id="two">   Last.\n   </p>');
    const range = rangeOverBlocks(root.querySelector('#one')!, root.querySelector('#two')!)!;
    expect(range.toString().startsWith('First.')).toBe(true);
    expect(range.toString().endsWith('Last.')).toBe(true);
  });

  it('keeps the end that has words where the other has none', () => {
    // Alt-clicking an empty list item should leave the run you had, not throw
    // it away for a block there is nothing to quote from.
    const root = page('<p id="one">Kept.</p><li id="two"><img alt=""></li>');
    expect(rangeOverBlocks(root.querySelector('#one')!, root.querySelector('#two')!)!.toString()).toBe(
      'Kept.',
    );
  });

  it('is nothing where neither end has words', () => {
    const root = page('<p id="one"><img alt=""></p><p id="two">   </p>');
    expect(rangeOverBlocks(root.querySelector('#one')!, root.querySelector('#two')!)).toBeNull();
  });

  it('runs from a block to one nested inside it without inverting', () => {
    const root = page('<blockquote id="outer">Opening.<p id="inner">Inside.</p></blockquote>');
    const outer = root.querySelector('#outer')!;
    const inner = root.querySelector('#inner')!;
    expect(rangeOverBlocks(inner, outer)!.collapsed).toBe(false);
    expect(rangeOverBlocks(inner, outer)!.toString()).toBe(rangeOverBlocks(outer, inner)!.toString());
  });
});
