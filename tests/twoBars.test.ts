import { describe, expect, it } from 'vitest';
import { cardAfterSelecting, type NoteCardState } from '../src/content/controller';

/**
 * One bar at a time.
 *
 * Found by selecting a paragraph that was already highlighted. Kona drew the
 * bar for the highlight under the cursor and the bar for the new selection in
 * the same place, 2px apart and overlapping for 96 of their width, both at
 * `z-index: 2147483647`, so the page showed a single mangled control with
 * *Note* on it twice and a *Delete* in the middle of it.
 *
 * Reachable in one gesture on anything already marked: a triple-click, or a
 * click followed by a drag. The two states are both true at that moment, so
 * the fix is not to hide one but to decide which intention is current.
 */
const bar: NoteCardState = { markId: 'm1', position: { top: 200, left: 60 }, focusNote: false };
const pad: NoteCardState = { ...bar, focusNote: true };

describe('selecting text while a highlight is open', () => {
  it('closes the highlight’s bar, because the selection is the newer intention', () => {
    expect(cardAfterSelecting(bar)).toBeNull();
  });

  it('leaves a note you are writing alone', () => {
    // The pad is not a bar and cannot collide with one. In the page it closes
    // itself first anyway: a mousedown anywhere outside it saves what was
    // typed (Note.tsx), so this is never what shuts a pad. It is here so that
    // this is not the code that drops a draft if a selection ever arrives by
    // another route.
    expect(cardAfterSelecting(pad)).toBe(pad);
  });

  it('has nothing to say when no highlight was open', () => {
    expect(cardAfterSelecting(null)).toBeNull();
  });
});
