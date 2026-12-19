import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Note } from '../src/ui/Note';
import { DEFAULT_PENS } from '../src/core/pens';
import type { PenId } from '../src/core/types';
import type { KonaController, NoteCardState } from '../src/content/controller';
import type { Mark } from '../src/core/types';

/** The case the note card is handed, so the colour can be changed in it (12). */
const PENS: PenId[] = DEFAULT_PENS;

let host: HTMLElement | undefined;

function draw(node: preact.ComponentChild): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  render(node as never, host);
  return host;
}

/** Long enough for preact's effects to have run. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = undefined;
});

const mark = {
  id: 'm1',
  site: 'web',
  pageId: 'c1',
  pageTitle: 'How an amoeba moves',
  url: 'https://example.org/a',
  label: '',
  color: 'blue',
  snapshot: 'The outer layer stiffens into a gel',
  tags: ['osmosis'],
  createdAt: 0,
  updatedAt: 0,
} as Mark;

const card: NoteCardState = { markId: 'm1', position: { top: 200, left: 60 }, focusNote: true };

function stub(overrides: Partial<KonaController> = {}): KonaController {
  return {
    saveNote: vi.fn(),
    updateMark: vi.fn(),
    remove: vi.fn(),
    closeCard: vi.fn(),
    ...overrides,
  } as unknown as KonaController;
}

describe('the note editor', () => {
  it('is your words and your tags, and nothing the bar already has', () => {
    // 10c puts the pens and Delete on the bar, and the editor opens from it.
    // Repeating them here is the same control in two places.
    const el = draw(<Note pens={PENS} card={card} mark={mark} controller={stub()} />);
    expect(el.querySelector('.kona-note-text')).not.toBeNull();
    expect(el.querySelector('.kona-bar-pen')).toBeNull();
    expect(el.textContent).not.toMatch(/delete/i);
  });

  it('opens on what was already written', () => {
    const el = draw(<Note pens={PENS} card={card} mark={{ ...mark, note: 'active or passive?' }} controller={stub()} />);
    expect(el.querySelector<HTMLTextAreaElement>('.kona-note-text')?.value).toBe(
      'active or passive?',
    );
  });

  it('saves what is in the box, not what a stale render thought', () => {
    const controller = stub();
    const el = draw(<Note pens={PENS} card={card} mark={mark} controller={controller} />);
    const area = el.querySelector<HTMLTextAreaElement>('.kona-note-text')!;
    area.value = 'typed after the render';
    el.querySelector<HTMLElement>('.kona-note-save')?.click();
    expect(controller.saveNote).toHaveBeenCalledWith('m1', 'typed after the render');
  });

  it('keeps what was typed when you click away, rather than throwing it out', async () => {
    // Losing a sentence because you looked at the page it was about would be
    // the worst small failure this screen has available.
    const controller = stub();
    const el = draw(<Note pens={PENS} card={card} mark={mark} controller={controller} />);
    // preact schedules effects on an animation frame, which happy-dom backs
    // with a timer, so the click-away listener is not attached on the tick
    // the component renders, nor on the next one. Measured: it needs a frame.
    await settled();
    el.querySelector<HTMLTextAreaElement>('.kona-note-text')!.value = 'half a thought';
    window.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(controller.saveNote).toHaveBeenCalledWith('m1', 'half a thought');
  });

  it('shows the tags it has and takes one off when clicked', () => {
    const controller = stub();
    const el = draw(<Note pens={PENS} card={card} mark={mark} controller={controller} />);
    const tag = el.querySelector<HTMLElement>('.kona-note-tag');
    expect(tag?.textContent).toContain('osmosis');
    tag?.click();
    expect(controller.updateMark).toHaveBeenCalledWith('m1', { tags: [] });
  });

  it('says what the note is about when there is no highlight to sit beside', () => {
    const el = draw(<Note pens={PENS} card={{ ...card, position: null }} mark={mark} controller={stub()} />);
    expect(el.querySelector('.kona-note-quote')?.textContent).toBe(
      'The outer layer stiffens into a gel',
    );
    expect(el.querySelector('.kona-note')?.className).toContain('kona-note--docked');
  });

  it('does not repeat the passage when it is sitting on it', () => {
    const el = draw(<Note pens={PENS} card={card} mark={mark} controller={stub()} />);
    expect(el.querySelector('.kona-note-quote')).toBeNull();
  });

  it('closes on Escape without saving over what is there', () => {
    const controller = stub();
    const el = draw(<Note pens={PENS} card={card} mark={mark} controller={controller} />);
    el.querySelector('.kona-note')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(controller.closeCard).toHaveBeenCalled();
  });
});

describe('the note and the keyboard', () => {
  const press = (on: Element, init: KeyboardEventInit) =>
    on.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

  it('goes on to the tag box when a tag is taken off, not out to the page', async () => {
    const where = draw(<Note card={card} mark={mark} controller={stub()} pens={PENS} />);
    await settled();
    const tag = where.querySelector<HTMLElement>('.kona-note-tag')!;
    tag.focus();
    tag.click();
    expect(document.activeElement).toBe(where.querySelector('.kona-note-tag-input'));
  });

  it('leaves Escape and Enter to whoever is choosing characters', async () => {
    const controller = stub();
    const where = draw(<Note card={card} mark={mark} controller={controller} pens={PENS} />);
    await settled();
    press(where.querySelector('textarea')!, { key: 'Escape', isComposing: true });
    expect(controller.closeCard).not.toHaveBeenCalled();
    const box = where.querySelector<HTMLInputElement>('.kona-note-tag-input')!;
    box.value = 'にほん';
    press(box, { key: 'Enter', isComposing: true });
    expect(controller.updateMark).not.toHaveBeenCalled();
    expect(box.value).toBe('にほん');
  });
});
