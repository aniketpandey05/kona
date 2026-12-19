/**
 * Flattens the visible text of an element into one string and keeps a map back
 * to the DOM text nodes, so string offsets can become Ranges and vice versa.
 */

export interface TextIndex {
  root: Element;
  text: string;
  nodes: Text[];
  /** starts[i] is the offset in `text` where nodes[i] begins. */
  starts: number[];
}

export interface TextSpan {
  start: number;
  end: number;
}

/**
 * Text inside these is page chrome, not message content.
 *
 * What counts is whether a person can see the words and select them, which
 * `aria-hidden` mostly says and sometimes does not. It hides icons drawn from
 * letters (*content_copy*) and the twin copies a page makes for the eye, so it
 * stays. But Gemini draws the question you asked in `.query-text-line`s it
 * hides from screen readers, and tells them the same in a `.cdk-visually-hidden`
 * that is never drawn, as it does *You said* and *Gemini said*. Read the
 * ordinary way, your own question was the invisible *You said* and none of its
 * words, so nothing in it could be kept.
 */
export const DEFAULT_SKIP =
  'button, svg, script, style, textarea, [aria-hidden="true"]:not(.query-text-line), .sr-only, .cdk-visually-hidden, [data-kona-ui]';

export function buildTextIndex(root: Element, skip: string = DEFAULT_SKIP): TextIndex {
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = '';
  // Walked by hand so that a skipped element is passed over once, whole. This
  // runs every time a page changes, and asking each piece of text whether any
  // of its ancestors is skipped was most of what that cost.
  let node: Node | null = root.matches(skip) ? null : root.firstChild;
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const { data } = node as Text;
      if (data) {
        nodes.push(node as Text);
        starts.push(text.length);
        text += data;
      }
    } else if (
      node.firstChild &&
      node.nodeType === Node.ELEMENT_NODE &&
      !(node as Element).matches(skip)
    ) {
      node = node.firstChild;
      continue;
    }
    while (node && !node.nextSibling) {
      node = node.parentNode;
      if (node === root) return { root, text, nodes, starts };
    }
    node = node?.nextSibling ?? null;
  }
  return { root, text, nodes, starts };
}

export function rangeFromSpan(index: TextIndex, span: TextSpan): Range | null {
  if (span.end <= span.start) return null;
  const start = pointAt(index, span.start, 'start');
  const end = pointAt(index, span.end, 'end');
  if (!start || !end) return null;
  const range = index.root.ownerDocument.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return range;
}

/** Converts a DOM Range (e.g. the user's selection) to offsets, clipped to the indexed element. */
export function spanFromRange(index: TextIndex, range: Range): TextSpan | null {
  const start = boundaryToOffset(index, range.startContainer, range.startOffset);
  const end = boundaryToOffset(index, range.endContainer, range.endOffset);
  return end > start ? { start, end } : null;
}

// At a boundary between two nodes, a span start belongs to the later node and a span end to the earlier one.
function pointAt(index: TextIndex, offset: number, bias: 'start' | 'end') {
  const { nodes, starts, text } = index;
  if (bias === 'start' ? offset >= text.length : offset > text.length) return null;
  // The last node that begins early enough.
  let low = 0;
  let high = nodes.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (bias === 'start' ? starts[middle]! <= offset : starts[middle]! < offset) low = middle;
    else high = middle - 1;
  }
  const node = nodes[low];
  // Never past the end of a node that has been cut short since it was read.
  return node ? { node, offset: Math.min(offset - starts[low]!, node.data.length) } : null;
}

function boundaryToOffset(index: TextIndex, container: Node, offset: number): number {
  const { nodes, starts, text } = index;
  if (container.nodeType === Node.TEXT_NODE) {
    const i = nodes.indexOf(container as Text);
    if (i !== -1) return starts[i]! + Math.min(offset, (container as Text).data.length);
  }
  // Boundary is between nodes, inside skipped text, or outside the root: snap to the next indexed node.
  for (let i = 0; i < nodes.length; i++) {
    if (isAtOrAfter(nodes[i]!, container, offset)) return starts[i]!;
  }
  return text.length;
}

function isAtOrAfter(node: Node, container: Node, offset: number): boolean {
  const child = container.nodeType === Node.TEXT_NODE ? null : container.childNodes[offset];
  if (child) {
    return child === node || !!(child.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
  }
  const position = container.compareDocumentPosition(node);
  return (
    !!(position & Node.DOCUMENT_POSITION_FOLLOWING) &&
    !(position & Node.DOCUMENT_POSITION_CONTAINED_BY)
  );
}
