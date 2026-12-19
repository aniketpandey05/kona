/**
 * Getting the words you kept onto the screen.
 *
 * The browser's own scrollIntoView does the moving, because it knows every
 * kind of box a page can scroll in: the body, a box with its scrollbar hidden
 * and moved by script, a list that runs from the bottom up, a 'show more' box
 * cut off at a height. Measuring those by hand missed all four, and the words
 * stayed off the screen with nothing said.
 *
 * It only knows elements, though, and centring the element the words start in
 * is the same as centring the words only while that element is a paragraph.
 * In a long code block, a table cell or a page that puts everything in one
 * `div`, the middle of the element can be screens away from the words. So
 * there it brings the element in at the top, and then goes the rest of the
 * way by where the words are.
 */

/** Room to leave above a passage too tall to sit in the middle. */
const HEADROOM = 80;

/** Where the passage begins, as a box on the screen. Null where it is not drawn. */
export function firstBox(range: Range): DOMRect | null {
  for (const box of range.getClientRects()) {
    if (box.width > 0 && box.height > 0) return box;
  }
  return null;
}

/**
 * Open anything folded over the words.
 *
 * Only `<details>`, which the browser's own find and a text fragment link both
 * open for the same reason. Nothing is put back: you asked to be taken there.
 */
export function unfold(range: Range): void {
  let at: Element | null | undefined = elementOf(range).closest('details:not([open])');
  while (at) {
    at.setAttribute('open', '');
    at = at.parentElement?.closest('details:not([open])');
  }
}

/** The element the passage starts in: the picture itself, for a picture. */
function elementOf(range: Range): Element {
  const { startContainer: node, startOffset } = range;
  if (node instanceof Element) {
    const child = node.childNodes[startOffset];
    return child instanceof Element ? child : node;
  }
  return node.parentElement ?? document.documentElement;
}

/**
 * Whether a box can be scrolled, by a person or by a script.
 *
 * `hidden` as well as the kinds with a scrollbar: a page that draws its own
 * scrollbar hides the real one and moves the box by script, and a box cut off
 * at a height can be moved the same way.
 */
function scrolls(el: Element): boolean {
  const { overflowX, overflowY } = getComputedStyle(el);
  const down = /auto|scroll|overlay|hidden/.test(overflowY) && el.scrollHeight > el.clientHeight + 1;
  const across = /auto|scroll|overlay|hidden/.test(overflowX) && el.scrollWidth > el.clientWidth + 1;
  return down || across;
}

/**
 * Every box the words scroll in, innermost first, ending with the page.
 *
 * The body is one of them when it scrolls for itself, which it does once the
 * root says anything about overflow; until then what it says is the page's.
 */
function scrollersAround(range: Range): Element[] {
  const page = document.scrollingElement ?? document.documentElement;
  const root = getComputedStyle(document.documentElement);
  const bodyScrolls = root.overflowX !== 'visible' || root.overflowY !== 'visible';
  const found: Element[] = [];
  for (let at: Element | null = elementOf(range); at && at !== page; at = at.parentElement) {
    if (at === document.documentElement || (at === document.body && !bodyScrolls)) continue;
    if (scrolls(at)) found.push(at);
  }
  return [...found, page];
}

const within = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** The part of the screen a scroller shows. For the page itself, all of it. */
function windowOf(scroller: Element, isPage: boolean) {
  if (isPage) return { top: 0, left: 0, height: innerHeight, width: innerWidth };
  const box = scroller.getBoundingClientRect();
  return {
    top: box.top + scroller.clientTop,
    left: box.left + scroller.clientLeft,
    height: scroller.clientHeight,
    width: scroller.clientWidth,
  };
}

/**
 * How far a scroller can go from where it is, up and down.
 *
 * A list laid out from the bottom up starts at 0 and scrolls into negative
 * numbers, so the room is measured from its own end rather than assumed.
 */
function roomIn(scroller: Element): { up: number; down: number } {
  const { display, flexDirection } = getComputedStyle(scroller);
  const reversed = /flex/.test(display) && flexDirection === 'column-reverse';
  const span = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  const [low, high] = reversed ? [-span, 0] : [0, span];
  return { up: low - scroller.scrollTop, down: high - scroller.scrollTop };
}

/**
 * Bring the words to the middle of whatever they are in.
 *
 * Where the element holding them fits on the screen and shows them, that is
 * the browser's scrollIntoView, as it always was. Where it is taller than the
 * screen, or scrolls them out of sight itself, the element is brought in at
 * once and the rest is done by the words' own position.
 */
export function scrollToWords(range: Range, behavior: 'smooth' | 'instant'): void {
  const box = firstBox(range);
  if (!box) return;
  const target = elementOf(range);
  const around = target.getBoundingClientRect();
  const outer = scrollersAround(range).filter((each) => each !== target);
  const view = windowOf(outer[0]!, outer.length === 1);
  const shows = box.top >= around.top && box.bottom <= around.bottom;
  if (shows && around.height <= view.height - HEADROOM * 2) {
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior });
    return;
  }
  target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
  byTheWords(range, behavior);
}

/**
 * Scroll by where the words are, innermost box first.
 *
 * Where everything ends up is worked out before anything moves. A smooth
 * scroll has not happened yet when the next box out is being measured, so
 * measuring as it goes would move every outer one by the wrong amount.
 */
function byTheWords(range: Range, behavior: 'smooth' | 'instant'): void {
  const box = firstBox(range);
  if (!box) return;
  const whole = range.getBoundingClientRect();
  let { top, left } = box;
  const height = Math.max(box.height, whole.bottom - box.top);

  const scrollers = scrollersAround(range);
  scrollers.forEach((scroller, i) => {
    const view = windowOf(scroller, i === scrollers.length - 1);
    const spare = view.height - height;
    const wanted = view.top + (spare > HEADROOM * 2 ? spare / 2 : Math.min(HEADROOM, view.height / 4));
    const room = roomIn(scroller);
    const down = within(top - wanted, room.up, room.down);
    // Sideways only when the words begin out of sight. A code block that
    // slides across every time you land in it is one you lose your place in.
    const hidden = left < view.left || left > view.left + view.width - 40;
    const across = hidden ? left - view.left - HEADROOM / 2 : 0;
    if (Math.abs(down) >= 1 || across) scroller.scrollBy({ top: down, left: across, behavior });
    top -= down;
    left -= across;
  });
}

/** Whether the beginning of the passage can be seen, in every box it is shown in. */
export function canSeeWords(range: Range): boolean {
  const box = firstBox(range);
  if (!box) return false;
  const scrollers = scrollersAround(range);
  return scrollers.every((scroller, i) => {
    const view = windowOf(scroller, i === scrollers.length - 1);
    return box.bottom > view.top && box.top < view.top + view.height;
  });
}
