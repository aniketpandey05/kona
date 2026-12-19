import type { JSX, RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { KonaController, NoteCardState, ViewState } from '../content/controller';
import { penToUse } from '../core/palette';
import { penOf } from '../core/pens';
import type { Mark, PenId } from '../core/types';
import { useFocusBack, useFocusKept } from './focus';

/** Enough to decide whether the bar fits under the selection or has to go above it. */
const BAR_HEIGHT = 37;
const BAR_GAP = 10;
/** What is left between the bar and the edge of the window. */
const BAR_EDGE = 8;

/**
 * Keep the whole bar in the window.
 *
 * It starts where the words do, and near the right edge of a page that put
 * Note, and the × that takes a highlight out of a space, off the screen. How
 * wide it is depends on the pens and on the name of a space, so it is measured
 * once it is drawn and before it is seen, rather than guessed at.
 */
function useInsideWindow(bar: RefObject<HTMLElement>, left: number): void {
  useLayoutEffect(() => {
    const here = bar.current;
    if (!here) return;
    const room = document.documentElement.clientWidth || innerWidth;
    const furthest = Math.max(BAR_EDGE, room - here.offsetWidth - BAR_EDGE);
    here.style.setProperty('--kona-bar-left', `${Math.min(left, furthest)}px`);
    // On a phone the mark stands above the bar (panel.css), which has a second
    // row where a space is named.
    here.parentElement?.style.setProperty('--kona-bar-height', `${here.offsetHeight}px`);
  });
}

/** The pen it is in already, or the first thing on the bar. */
const firstOn = (bar: HTMLElement) =>
  bar.querySelector<HTMLElement>('.kona-bar-pen--in-use') ?? bar.querySelector('button');

interface BarProps {
  top: number;
  left: number;
  /** The pen it is already marked in, ringed. Absent before anything is marked. */
  inUse?: PenId;
  onPick: (color: PenId) => void;
  onNote: () => void;
  /** Only an existing highlight can be deleted, so only then is this given (10c). */
  onDelete?: () => void;
  /** The active space this one went into, when it did. 2g's escape hatch. */
  inSpace?: { name: string; onKeepOut: () => void };
  /** The palette, which is a set of pens you add to (12). */
  pens: PenId[];
  /** What the bar is for, for somebody who cannot see where it is sitting. */
  label: string;
  /** Opened from the keyboard, so the keyboard goes to it. */
  takeFocus?: boolean;
  onEscape: () => void;
}

/**
 * The bar itself. Six inputs, each doing one thing, because the five copies
 * 3b replaced became five copies by growing a prop at a time.
 */
function Bar({
  top,
  left,
  inUse,
  onPick,
  onNote,
  onDelete,
  inSpace,
  pens,
  label,
  takeFocus,
  onEscape,
}: BarProps): JSX.Element {
  const bar = useRef<HTMLDivElement>(null);
  useInsideWindow(bar, left);
  useFocusBack(bar);
  useFocusKept(bar, firstOn);
  // Onto the pen in use, so that Enter pressed once too often changes nothing.
  // It went to the first pen, and that second press repainted the highlight.
  useEffect(() => {
    if (takeFocus && bar.current) firstOn(bar.current)?.focus({ preventScroll: true });
  }, [takeFocus]);

  return (
    <div
      ref={bar}
      class="kona-bar"
      role="group"
      aria-label={label}
      // Answered here as well as on the page. Keys pressed inside Kona are
      // kept from the site's own shortcuts, so the page never hears this one.
      onKeyDown={(event) => {
        if (event.key === 'Escape') onEscape();
      }}
      // Handed over as custom properties rather than as top and left, because
      // on a phone the bar is fixed to the foot of the screen (22) and an
      // inline `top` would beat the rule that puts it there.
      style={{ '--kona-bar-top': `${top}px`, '--kona-bar-left': `${left}px` } as never}
      // Keep the page's selection alive while the bar is clicked: losing it
      // would throw away the thing being marked.
      onMouseDown={(event) => event.preventDefault()}
    >
      {pens.map((id) => {
        const pen = penOf(id);
        return (
          <button
            key={id}
            type="button"
            class={id === inUse ? 'kona-bar-pen kona-bar-pen--in-use' : 'kona-bar-pen'}
            style={{ background: pen.ink }}
            aria-label={id === inUse ? `${pen.name}, in use` : pen.name}
            onClick={() => onPick(id)}
          />
        );
      })}
      <span class="kona-bar-divider" aria-hidden="true" />
      <button type="button" class="kona-bar-action" onClick={onNote}>
        Note
      </button>
      {onDelete && (
        <>
          <span class="kona-bar-divider" aria-hidden="true" />
          <button type="button" class="kona-bar-action kona-bar-action--danger" onClick={onDelete}>
            Delete
          </button>
        </>
      )}
      {/* 2g. Where it went, and the one control that takes it back out. The
          same element doing the safety job and the escape hatch, rather than
          two: and one tap, never a modifier key, because a phone has none. */}
      {inSpace && (
        <>
          <span class="kona-bar-divider" aria-hidden="true" />
          <span class="kona-bar-space">
            <span class="kona-bar-space-name">In {inSpace.name}</span>
            <button
              type="button"
              class="kona-bar-space-out"
              aria-label={`Keep this out of ${inSpace.name}, library only`}
              onClick={inSpace.onKeepOut}
            >
              ×
            </button>
          </span>
        </>
      )}
    </div>
  );
}

/**
 * Marking something: the bar sits by the selection, and a pen makes the
 * highlight.
 *
 * **On a phone it is fixed to the foot of the screen instead (22)**, which is
 * a stylesheet rule rather than a second component: the contents are the same
 * contents, and two bars would be two things to keep in step.
 *
 * The reasoning is worth keeping next to the code, because the shape looks
 * arbitrary until you have it. The phone's own menu over selected text, Copy,
 * Look Up, Share, is not ours to replace or move, and it appears *beside the
 * text*. So anything Kona places relative to the selection is placed relative
 * to a thing it does not control. Dropping the assumption that Kona has to be
 * near the selection dissolves the collision: a bar in the same place every
 * time never meets that menu, and it is where the thumb already is. On a
 * phone, reach beats proximity.
 *
 * Still to be tried on a real iPhone, and one answer could overturn it: if
 * tapping Kona's bar clears the selection, every in-page option dies and
 * capture becomes the share route (1h) on both platforms. A bottom bar is no
 * more exposed to that than the dot it replaced.
 */
export function SelectionBar({
  selection,
  controller,
  pens,
  lastPen,
}: {
  selection: NonNullable<ViewState['selection']>;
  controller: KonaController;
  pens: PenId[];
  /** The pen marked with last, which is the one Note will use. */
  lastPen: PenId | null;
}): JSX.Element {
  const fitsBelow = innerHeight - selection.bottom > BAR_HEIGHT + BAR_GAP * 2;
  const top = fitsBelow
    ? selection.bottom + BAR_GAP
    : Math.max(BAR_GAP, selection.top - BAR_HEIGHT - BAR_GAP);

  if (selection.streaming) return <WaitBar top={top} left={selection.left} />;

  return (
    <Bar
      top={top}
      left={selection.left}
      pens={pens}
      label="Highlight what you selected"
      onEscape={() => controller.dismiss()}
      // Deliberately no `inUse` here. On the bar for a highlight you already
      // made, a ringed pen means *this is the colour it is*. Ringing one here
      // to mean *this is the colour Note would use* gives the same mark two
      // meanings, and a test said so before anybody had to look at it.
      onPick={(color) => void controller.highlight(color)}
      onNote={() => void controller.highlight(penToUse(pens, lastPen), { withNote: true })}
    />
  );
}

function WaitBar({ top, left }: { top: number; left: number }): JSX.Element {
  const bar = useRef<HTMLDivElement>(null);
  useInsideWindow(bar, left);
  return (
    <div
      ref={bar}
      class="kona-bar"
      style={{ '--kona-bar-top': `${top}px`, '--kona-bar-left': `${left}px` } as never}
    >
      <span class="kona-bar-wait">Wait for the reply to finish</span>
    </div>
  );
}

/**
 * 10c. Tapping a highlight you already made brings up the same bar, now with
 * delete. Not archive: archiving leaves a highlight painted, so doing it here
 * would change nothing you can see: it belongs in the library, which is the
 * list it affects (DEFINITIONS, Archive).
 */
export function MarkBar({
  card,
  mark,
  controller,
  inSpace,
  pens,
}: {
  card: NoteCardState;
  mark: Mark;
  controller: KonaController;
  pens: PenId[];
  /** Named only when this highlight is actually in the active space. */
  inSpace?: string;
}): JSX.Element | null {
  if (!card.position) return null;
  return (
    <Bar
      top={card.position.top}
      left={card.position.left}
      pens={pens}
      label="This highlight"
      takeFocus={card.takeFocus}
      onEscape={() => controller.dismiss()}
      inUse={mark.color}
      inSpace={
        inSpace ? { name: inSpace, onKeepOut: () => void controller.keepOutOfSpace(mark.id) } : undefined
      }
      onPick={(color) => void controller.updateMark(mark.id, { color })}
      // Opens the note editor on the same highlight, which is this bar's Note
      // button doing the one thing the bar itself has no room for.
      onNote={() => controller.editNote(mark.id)}
      onDelete={() => void controller.remove(mark.id)}
    />
  );
}
