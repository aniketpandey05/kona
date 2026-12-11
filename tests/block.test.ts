import { describe, expect, it } from 'vitest';
import { blockAt, rangeOverBlock } from '../src/core/block';

/**
 * Taking a paragraph whole.
 *
 * The cases that matter are the boundaries. A browser's own triple-click
 * already selects a paragraph and ends the range past the closing tag, so the
 * stored quote carries the indentation between two blocks in the markup. That
 * never stopped a highlight being found again, because `collapseQuote` trims
 * before it matches, but it is wrong everywhere the passage is shown rather
 * than searched. These assert the trimming that triple-click does not do.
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
