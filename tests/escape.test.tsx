import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Panel } from '../src/ui/Panel';
import type { KonaController, NoteCardState, ViewState } from '../src/content/controller';
import { DEFAULT_PENS } from '../src/core/pens';

/**
 * Escape, and what it closes.
 *
 * The panel is a dialog and the × was the only way out of it without a mouse.
 * Worse, while a bar was up Escape did nothing at all, so there were states
 * the keyboard could not leave.
 *
 * The rule is innermost first, one press per thing: the note editor answers
 * first, then a bar, then the panel. Each of those is in a different file,
 * which is exactly why the order is worth a test rather than a comment.
 */
let host: HTMLElement | undefined;

afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = undefined;
});

const base: ViewState = {
  enabled: true,
  pageId: 'c1',
  items: [],
  undo: null,
  selection: null,
  card: null,
  health: 'ok',
  settled: true,
  noun: 'page',
  pens: DEFAULT_PENS,
  outlines: [],
} as unknown as ViewState;

const controller = () =>
  ({
    subscribe: vi.fn(() => () => undefined),
    getState: vi.fn(() => base),
    dismiss: vi.fn(),
    preview: vi.fn(),
  }) as unknown as KonaController;

function draw(state: ViewState, kona = controller()) {
  host = document.createElement('div');
  document.body.append(host);
  render(<Panel state={state} controller={kona} />, host);
  return host;
}

/**
 * A generous wait, on purpose.
 *
 * These assert on a Preact effect: render, then the effect attaches a
 * listener, then a key press re-renders. Under a loaded suite that chain took
 * longer than vi.waitFor's one-second default, so the test passed alone and
 * failed with the other forty-five files running. A flake is worse than a
 * failure, because it fails in CI on somebody else's afternoon.
 */
const PATIENT = { timeout: 5000 };

const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

/**
 * Long enough for Preact to render *and* run the effect that attaches the
 * listener. A microtask is not: the listener goes on after the paint, so a
 * test that only awaited a resolved promise pressed Escape at a document
 * nothing was listening to and watched the panel stay open.
 */
const settle = () => new Promise((done) => setTimeout(done, 20));
const openPanel = (where: HTMLElement) => where.querySelector<HTMLElement>('.kona-rest')?.click();

describe('Escape, with the panel open', () => {
  it('closes it, which only the × could do before', async () => {
    const where = draw(base);
    openPanel(where);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);
    await settle();

    escape();
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).toBeNull(), PATIENT);
    // Back to the mark it rests as, rather than to nothing at all.
    expect(where.querySelector('.kona-rest')).not.toBeNull();
  });

  it('leaves it alone while a bar is over a selection', async () => {
    // The bar answers this press. The panel is the room around it and closes
    // on the next one, so one press never takes away two things.
    const where = draw({ ...base, selection: { top: 10, bottom: 20, left: 5, streaming: false } });
    openPanel(where);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);

    escape();
    await settle();
    expect(where.querySelector('.kona-panel')).not.toBeNull();
  });

  it('leaves it alone while a bar is over a highlight', async () => {
    const card: NoteCardState = { markId: 'm1', position: { top: 20, left: 5 }, focusNote: false };
    const where = draw({ ...base, card });
    openPanel(where);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);

    escape();
    await settle();
    expect(where.querySelector('.kona-panel')).not.toBeNull();
  });

  it('stops listening once it is closed', async () => {
    // A listener left on the document after the panel has gone is the kind of
    // thing that works until a second Escape does something surprising.
    const where = draw(base);
    openPanel(where);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);
    await settle();
    escape();
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).toBeNull(), PATIENT);

    expect(() => escape()).not.toThrow();
    expect(where.querySelector('.kona-panel')).toBeNull();
  });
});

/**
 * The same press, made from inside the panel.
 *
 * Kona keeps the keys pressed in its own layer away from the site's shortcuts,
 * so one of them never reaches the document, and the document was the only
 * place anybody was listening. Escape worked until the moment you used the
 * panel, which is the moment you would want it.
 */
describe('Escape, pressed inside the panel', () => {
  const pressIn = (where: HTMLElement, what: string) => {
    // Stopped at the host, exactly as WXT's `isolateEvents` stops it.
    where.addEventListener('keydown', (event) => event.stopPropagation());
    where
      .querySelector(what)!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  };

  it('closes it', async () => {
    const where = draw(base);
    openPanel(where);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);

    pressIn(where, '.kona-panel-close');
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).toBeNull(), PATIENT);
  });

  it('closes the bar first when there is one, and leaves the panel', async () => {
    const kona = controller();
    const card: NoteCardState = { markId: 'm1', position: { top: 20, left: 5 }, focusNote: false };
    const where = draw({ ...base, card }, kona);
    openPanel(where);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);

    pressIn(where, '.kona-panel-close');
    await settle();
    expect(kona.dismiss).toHaveBeenCalledOnce();
    expect(where.querySelector('.kona-panel')).not.toBeNull();
  });

  it('gives the keyboard back to the mark it opened from', async () => {
    const where = draw(base);
    // Opened with Enter, which is a click that counts no presses.
    where.querySelector<HTMLElement>('.kona-rest')!.click();
    await vi.waitFor(
      () => expect(document.activeElement?.classList.contains('kona-panel')).toBe(true),
      PATIENT,
    );
    pressIn(where, '.kona-panel-close');
    await vi.waitFor(
      () => expect(document.activeElement?.classList.contains('kona-rest')).toBe(true),
      PATIENT,
    );
  });
});
