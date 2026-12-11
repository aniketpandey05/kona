/**
 * Taking a whole paragraph, rather than dragging across one.
 *
 * **Why a block and not a region.** The obvious version of this is a lasso:
 * draw a shape and keep whatever falls inside it. The obvious version is also
 * the one that fights the rest of Kona. A highlight is one contiguous passage,
 * because `quote.ts` stores an exact string with a prefix and a suffix and a
 * text fragment link addresses contiguous text. A freeform region over a page
 * with two columns, a pull quote or an aside takes text that is nowhere near
 * contiguous in the DOM, and what comes out is either several marks the person
 * did not ask for or one mark that can never be found again. Decision 13 calls
 * that second thing a lost highlight, and making them on purpose at the moment
 * of marking is the main ability getting worse.
 *
 * Hit-testing *blocks* instead has the opposite effect. Every mark is a whole
 * paragraph: long, distinctive, ending on a full stop rather than mid-word. It
 * is better input for the matcher than a careful drag is, so this makes
 * finding a passage again more reliable rather than less.
 *
 * **Why the boundaries are trimmed.** A browser's own triple-click already
 * selects a paragraph, and ends the range *past* the closing tag, so what gets
 * stored carries the indentation sitting between two blocks in the markup:
 *
 * ```
 * exact: "...so most tokens only talk to their neighbours.\n      \n      "
 * ```
 *
 * Nobody ever saw that, and the first version of this file claimed otherwise.
 * `collapseQuote` trims before it matches; `snapshot` is `collapseSpace` of
 * the exact, so the library and the Markdown export already showed the
 * passage tidy; `cleanPassage` does the same for a text fragment link; and
 * the painted rectangles come out identical either way, measured rather than
 * assumed. What it actually costs is one thing: a stored quote carrying page
 * indentation misses the literal match and lands on the whitespace pass
 * instead, on any copy of the page whose markup is wrapped differently. The
 * range this builds starts at the first character that is not a space and
 * ends after the last, so the record is the paragraph and nothing else.
 *
 * **Why the gesture is worth having, then.** One click rather than three, on
 * a list item or a heading or a code block where what a triple-click does
 * varies, and it composes: a second Alt-click grows the run through a whole
 * stretch of paragraphs, which no number of triple-clicks can do.
 */

/**
 * What counts as a paragraph to take whole.
 *
 * Only elements that hold prose. A `div` or a `section` is left out on
 * purpose: on a modern page either can wrap the entire article, and taking one
 * whole would quietly keep the page rather than the passage.
 */
const BLOCKS = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, pre, figcaption, dd, dt';

/**
 * The paragraph a node sits in, or null where it is not in one.
 *
 * `root` is the message's content root, so a click landing in the page's
 * furniture rather than in anything Kona can mark finds nothing, which is the
 * same answer `captureSelection` gives a selection made out there.
 */
export function blockAt(node: Node | null, root: Element): Element | null {
  if (!node) return null;
  const from = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  if (!from || !root.contains(from)) return null;
  const block = from.closest(BLOCKS);
  // `closest` walks past the root, so a paragraph wrapping the root itself is
  // not this message's paragraph and does not count.
  return block && root.contains(block) ? block : null;
}

/**
 * A range over exactly the words in a block.
 *
 * Returns null for a block holding no text at all, an empty `<li>` or a
 * paragraph that is only an image, because there is nothing there to quote.
 */
export function rangeOverBlock(block: Element): Range | null {
  const doc = block.ownerDocument;
  const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let first: { node: Text; offset: number } | null = null;
  let last: { node: Text; offset: number } | null = null;

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const from = text.data.search(/\S/);
    if (from === -1) continue;
    let to = text.data.length;
    while (to > from && /\s/.test(text.data.charAt(to - 1))) to--;
    first ??= { node: text, offset: from };
    // Every node with words in it moves the end, so the last one wins.
    last = { node: text, offset: to };
  }

  if (!first || !last) return null;
  const range = doc.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset);
  return range;
}

/**
 * A range from one block through another, trimmed at both far ends.
 *
 * 26a: the same block twice is just that block, so Alt-clicking the paragraph
 * you are already on changes nothing. Otherwise the two are put in the order
 * they appear on the page rather than the order they were clicked, so growing
 * a run upwards works exactly like growing it down.
 *
 * Everything between them comes with it. That is the point: a run is one
 * contiguous passage, the same thing a drag down the page would have taken,
 * and so still the one shape `quote.ts` and a text fragment link can hold.
 */
export function rangeOverBlocks(one: Element, two: Element): Range | null {
  if (one === two) return rangeOverBlock(one);
  const [first, last] =
    one.compareDocumentPosition(two) & Node.DOCUMENT_POSITION_FOLLOWING ? [one, two] : [two, one];
  const from = rangeOverBlock(first);
  const to = rangeOverBlock(last);
  // A block with no words in it is not an end to stop at. Keeping whichever
  // one does have words means Alt-clicking an empty list item leaves the run
  // you already had rather than throwing it away.
  if (!from || !to) return from ?? to;
  const range = first.ownerDocument.createRange();
  range.setStart(from.startContainer, from.startOffset);
  range.setEnd(to.endContainer, to.endOffset);
  return range;
}
