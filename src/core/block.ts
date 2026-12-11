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
 * `collapseQuote` trims before matching, so none of that stops a highlight
 * being found again. It is still wrong in everything that shows the passage
 * rather than searches it, the library and the Markdown export especially. The
 * range this builds starts at the first character that is not a space and ends
 * after the last, so the quote is the paragraph and nothing else.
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
