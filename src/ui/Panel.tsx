import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { storage } from '#imports';
import { ago } from '../core/ago';
import { imageKey } from '../core/image';
import { REPORT_URL } from '../core/report';
import type { ActiveSpaceState, KonaController, PanelItem, ViewState } from '../content/controller';
import type { Space } from '../core/spaces';
import { loadSpaces, watchSpaces } from '../core/store';
import type { Mark } from '../core/types';
import { Passage } from '../design/Passage';
import { useFocusKept } from './focus';
import { KonaMark } from './KonaMark';

/**
 * The panel in the page, rebuilt from decision 2 and the five boards in
 * design/mockups/panel.
 *
 * Three resting states rather than two (2b): out of the way, a mark that says
 * this page has something on it, and open when you ask. It is about *this
 * page* (2a), it floats and never pushes (2c), and where it sits is 2h.
 *
 * There are no per-item controls on a card. That is the design rather than a
 * gap: 10c puts changing a colour, writing a note and deleting on the bar you
 * get by tapping a highlight, not inline in a list.
 */
interface Props {
  state: ViewState;
  controller: KonaController;
}

export function Panel({ state, controller }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'page' | 'space'>('page');
  const count = state.items.length;
  const space = state.activeSpace;
  const blind = state.health === 'no-messages';
  const missing = state.items.filter((each) => !each.found);
  const here = state.items.filter((each) => each.found);
  // A chat keeps only part of itself on the page, so not being able to see a
  // passage there is the ordinary case and not news. It is only gone once
  // somebody has asked for it and the whole chat has been looked through.
  const away = state.noun === 'chat' ? missing.filter((each) => !each.sought) : [];
  // What the matcher could not find on this page, kept apart from what it
  // could (13). Live rather than stored: a page that was rewritten can be
  // rewritten back, and a highlight found again is not rotted. Nothing is
  // said while the page is still arriving, and nothing at all while Kona
  // cannot read it, because then it has not looked.
  const lost = blind || !state.settled ? [] : missing.filter((each) => !away.includes(each));
  const quiet = missing.filter((each) => !away.includes(each) && !lost.includes(each));

  // The space tab does not exist at all unless a space is active (2f), so if
  // the space is cleared while it is showing, fall back rather than show an
  // empty second view.
  useEffect(() => {
    if (!space && tab === 'space') setTab('page');
  }, [space, tab]);

  /**
   * The keyboard goes in with you and comes back out with you.
   *
   * Opening replaces the mark with the panel and closing replaces it back, so
   * the thing that had the keyboard is gone both times. Only for somebody who
   * is using one: taking it from a page you are reading with a mouse would
   * stop the page's own keys working.
   */
  const panel = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLButtonElement>(null);
  const follow = useRef<typeof panel | typeof mark | null>(null);
  useEffect(() => {
    if (!follow.current?.current) return;
    follow.current.current.focus({ preventScroll: true });
    follow.current = null;
  }, [open]);

  const show = (event: MouseEvent) => {
    follow.current = pressedByKey(event) ? panel : null;
    setOpen(true);
  };
  const held = useFocusKept(panel, (box) => box);
  const hide = () => {
    // Closed with the mouse, the × has the keyboard too, and handing it on to
    // the mark would have the next Space open this again instead of scrolling.
    follow.current = held.current ? mark : null;
    // Whatever the pointer was resting on goes without saying goodbye, and its
    // words would stay lit on the page.
    controller.preview(null);
    setOpen(false);
  };

  /**
   * Going to a highlight from the sheet closes it.
   *
   * Below 840px this lies over the foot of the window (2h), and the words land
   * in the middle of it, which is underneath. You asked to see them.
   */
  const go = (then: () => void) => {
    if (matchMedia(SHEET).matches) hide();
    then();
  };

  /**
   * Escape closes it.
   *
   * It is a dialog, and the × was the only way out of it without a mouse.
   *
   * Innermost first, which is what the guard is: a note editor and a bar over
   * a selection both answer Escape before this does, so one press closes the
   * thing you are actually in rather than the room around it. Press it again
   * and the room closes.
   *
   * This half is for a keyboard that is out on the page. The panel answers for
   * itself below, because a key pressed in here is kept from the site's own
   * shortcuts and so never reaches the document at all. That was the state in
   * which Escape did nothing: the one where you were using it.
   */
  useEffect(() => {
    if (!open || state.selection || state.card) return;
    const close = (event: Event) => {
      if ((event as KeyboardEvent).key === 'Escape' && !panel.current?.contains(event.target as Node)) hide();
    };
    // The layer too, for the rest of Kona that is not the panel: Undo is.
    const layer = panel.current?.getRootNode();
    document.addEventListener('keydown', close);
    if (layer !== document) layer?.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('keydown', close);
      layer?.removeEventListener('keydown', close);
    };
  }, [open, state.selection, state.card]);

  if (!open) {
    return (
      <button
        ref={mark}
        type="button"
        class={`kona-rest${count > 0 ? ' kona-rest--counted' : ''}${blind ? ' kona-rest--blind' : ''}`}
        onClick={show}
        aria-label={[
          count > 0 ? `Kona, ${count} on this ${state.noun}` : 'Kona',
          ...(blind ? ['does not recognise this page'] : []),
        ].join(', ')}
      >
        <KonaMark size={count > 0 ? 20 : 17} />
        {count > 0 && <span class="kona-rest-count">{count}</span>}
        {/* 2e. At rest too: if a space is active, the page says so without
            being opened, because that is when filing into the wrong one
            happens. */}
        {space && <GoingChip space={space} />}
      </button>
    );
  }

  return (
    // kona-slab is what tells the shared passage which room it is in. It is set
    // here, once, rather than passed to every passage, see design/passage.css.
    <div
      ref={panel}
      class="kona-panel kona-slab"
      role="dialog"
      aria-label={`Kona, on this ${state.noun}`}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        if (state.selection || state.card) controller.dismiss();
        else hide();
      }}
    >
      <div class="kona-panel-head">
        <KonaMark size={19} />
        <span class="kona-panel-name">Kona</span>
        {/* 3f: the button says Library, and the library holds both views. */}
        <button type="button" class="kona-panel-link" onClick={() => controller.openSiteLibrary()}>
          Library
        </button>
        <button
          type="button"
          class="kona-panel-close"
          aria-label="Close the panel"
          onClick={hide}
        >
          ×
        </button>
      </div>

      <GoingTo space={space} controller={controller} />

      {/* 2f describes a pair, *This page* and the space, appearing only when a
          space is active. A single tab is not a pair: it is a switch with
          nowhere to go, drawn above a list it is already describing, and on
          an empty page it was the second thing you saw. The count it carried
          is on the mark this panel rests as. */}
      {space && (
        <div class="kona-panel-tabs">
          <button
            type="button"
            class="kona-panel-tab"
            aria-current={tab === 'page' ? 'page' : undefined}
            onClick={() => setTab('page')}
          >
            This {state.noun} {count}
          </button>
          <button
            type="button"
            class="kona-panel-tab"
            aria-current={tab === 'space' ? 'page' : undefined}
            onClick={() => setTab('space')}
          >
            {space.name} {space.items.length}
          </button>
        </div>
      )}

      {/* One box that scrolls, with everything in it. The two lists used to
          scroll apart and shrink together, so three passages you could go to
          were a sliver above twelve you could not see, and a page that had
          lost ten pushed the one it still had off the foot of the panel. */}
      <div class="kona-panel-body">
        {/* Said where you would look for it, and instead of *nothing kept* or
            *this page has changed*, which is what a chat whose layout had moved
            used to be told. Both were untrue and neither was the site's fault
            being admitted to. */}
        {tab === 'page' && blind && (
          <section class="kona-lost" aria-label="Kona does not recognise this page">
            <p class="kona-lost-head">Kona does not recognise this page</p>
            <p class="kona-lost-says">
              The site may have changed how it is built. You can still highlight
              here, and everything you kept is safe in your library.{' '}
              <a class="kona-lost-report" href={REPORT_URL} target="_blank" rel="noopener noreferrer">
                Tell us
              </a>{' '}
              and it gets fixed sooner.
            </p>
          </section>
        )}

        {tab === 'page' ? (
          count === 0 ? (
            <p class="kona-panel-none">Nothing kept on this {state.noun} yet.</p>
          ) : (
            <>
              {/* 13: the failure of the one thing Kona promises, said in place.
                  It goes first and it is not a footnote on a row, because what
                  was lost is the *landing, not the quote*: the passage is still
                  yours, still searchable, still in its space. Kona copied it
                  when you kept it. */}
              {lost.length > 0 && (
                <section class="kona-lost" aria-label={`This ${state.noun} has changed`}>
                  <p class="kona-lost-head">This {state.noun} has changed</p>
                  <p class="kona-lost-says">
                    {lost.length === 1
                      ? 'The passage you kept is not in it any more. You still have the passage.'
                      : 'The passages you kept are not in it any more. You still have them.'}
                  </p>
                  <ul class="kona-panel-list">
                    {lost.map(({ mark }) => (
                      <li key={mark.id}>
                        {/* Not a button: there is nothing on this page to land
                            on, and a row that looks clickable and does nothing
                            is worse than one that does not. */}
                        <div class="kona-panel-card kona-panel-card--lost">
                          <Passage
                            color={mark.color}
                            text={mark.label || mark.snapshot}
                            note={mark.note}
                          />
                          <p class="kona-lost-kept">
                            kept {ago(mark.createdAt)} · still searchable
                            {space?.items.some((each) => each.id === mark.id)
                              ? ` · still in ${space.name}`
                              : ''}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {lost.length > 0 && here.length > 0 && (
                <p class="kona-lost-after">Still here on this {state.noun}</p>
              )}
              <Cards items={[...here, ...quiet]} controller={controller} go={go} />
              {/* Further up the same chat, or further down. Each one is still a
                  way there: pressing it is what makes Kona go and look. */}
              {away.length > 0 && (
                <>
                  <p class="kona-lost-after">Elsewhere in this chat</p>
                  <Cards items={away} controller={controller} go={go} />
                </>
              )}
            </>
          )
        ) : space && space.items.length === 0 ? (
          <p class="kona-panel-none">Nothing in {space.name} yet.</p>
        ) : (
          <ul class="kona-panel-list">
            {space?.items.map((mark) => (
              <li key={mark.id}>
                <Card mark={mark} onClick={() => go(() => controller.openMark(mark))} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** A button pressed with Enter or Space says so by counting no clicks. */
const pressedByKey = (event: MouseEvent) => event.detail === 0;

/** Where the panel is a sheet over the page: the width in panel.css (2h). */
const SHEET = '(max-width: 839px)';

/**
 * Highlights you can go to.
 *
 * From the keyboard, going to one also opens its bar. The bar is where colour,
 * note and delete live (10c) and a tap on the painted words was the only way
 * to it, so without a mouse a highlight could be made and never changed.
 */
function Cards({
  items,
  controller,
  go,
}: {
  items: PanelItem[];
  controller: KonaController;
  go: (then: () => void) => void;
}) {
  return (
    <ul class="kona-panel-list">
      {items.map(({ mark }) => (
        <li key={mark.id}>
          <Card
            mark={mark}
            onClick={(event) => go(() => controller.jump(mark.id, { thenOpen: pressedByKey(event) }))}
            onPreview={(on) => controller.preview(on ? mark.id : null)}
          />
        </li>
      ))}
    </ul>
  );
}

/** This screen's surroundings for the shared passage (3b). */
function Card({
  mark,
  onClick,
  onPreview,
}: {
  mark: Mark;
  onClick: (event: MouseEvent) => void;
  onPreview?: (on: boolean) => void;
}) {
  const picture = useKeptPicture(mark);
  return (
    <button
      type="button"
      class="kona-panel-card"
      onClick={onClick}
      // Hovering lights the passage up on the page behind, so you can see
      // which one a row is without leaving the list.
      onMouseEnter={() => onPreview?.(true)}
      onMouseLeave={() => onPreview?.(false)}
      onFocus={() => onPreview?.(true)}
      onBlur={() => onPreview?.(false)}
    >
      <Passage
        color={mark.color}
        text={mark.label || mark.snapshot}
        note={mark.note}
        isPicture={!!mark.image}
        picture={picture}
      />
    </button>
  );
}

/**
 * A kept picture's bytes, read straight from storage.
 *
 * The panel is the extension, so there is no bridge in the way here: it is
 * the library on a web page that has to ask for them. Still never the address
 * the picture came from, for the same reason as everywhere else (6, 18).
 */
function useKeptPicture(mark: Mark): string | null {
  const [data, setData] = useState<string | null>(null);
  useEffect(() => {
    if (!mark.image?.kept) {
      setData(null);
      return;
    }
    let stopped = false;
    void storage.getItem<string>(imageKey(mark.id)).then((kept) => {
      if (!stopped) setData(kept ?? null);
    });
    return () => {
      stopped = true;
    };
  }, [mark.id, mark.image?.kept]);
  return data;
}

/** The space's name at rest, small, so the resting mark can carry 2e too. */
function GoingChip({ space }: { space: ActiveSpaceState }) {
  return <span class="kona-rest-space">{space.name}</span>;
}

/**
 * 2e. The panel always says where highlights are going, in words, whenever a
 * space is active: and when that space is shared it says that too, with the
 * number of people, because a passage going somewhere other people can see it
 * is a different act from one going into your own library (25).
 */
function GoingTo(props: { space: ActiveSpaceState | null; controller: KonaController }) {
  const strip = useRef<HTMLDivElement>(null);
  return (
    <div ref={strip}>
      <Going {...props} strip={strip} />
    </div>
  );
}

function Going({
  space,
  controller,
  strip,
}: {
  space: ActiveSpaceState | null;
  controller: KonaController;
  strip: RefObject<HTMLDivElement>;
}) {
  // Asked in here, where the picker opens and closes: each press below removes
  // the button it was made on.
  useFocusKept(strip, (box) => box.querySelector('button') ?? box.closest<HTMLElement>('.kona-panel'));
  const [picking, setPicking] = useState(false);
  const [spaces, setSpaces] = useState<Space[]>([]);

  // Loaded only when the picker is asked for: the panel is usually never
  // opened, and a picker is rarer still. Read before it is drawn, so it does
  // not begin by saying there are none.
  const pick = () =>
    void loadSpaces().then((all) => {
      setSpaces(all);
      setPicking(true);
    });
  useEffect(() => (picking ? watchSpaces(setSpaces) : undefined), [picking]);

  const choose = (id: string | null) => {
    void controller.setActiveSpace(id);
    setPicking(false);
  };

  if (picking) {
    return (
      <div class="kona-going kona-going--picking">
        {/* 2i. A picker that switches, and never makes one. The cap at five is
            hard, and a wall hit here would have to either refuse with no
            explanation or sell Pro on top of somebody's article, which 25
            forbids the extension outright. So with none yet, it says where
            they come from rather than offering one dead choice. */}
        {spaces.length === 0 ? (
          <p class="kona-going-empty">
            No spaces yet. Make one in the library, then set it here and
            everything you mark goes into it.
          </p>
        ) : (
          <ul class="kona-going-list">
            {spaces.map((each) => (
              <li key={each.id}>
                <button type="button" class="kona-going-choice" onClick={() => choose(each.id)}>
                  {each.name}
                </button>
              </li>
            ))}
            <li>
              <button type="button" class="kona-going-choice" onClick={() => choose(null)}>
                The library only
              </button>
            </li>
          </ul>
        )}
      </div>
    );
  }

  // 2d and 2b: with no space set the panel is this page and nothing more, so
  // there is no strip at all, only the quiet way to set one.
  if (!space) {
    return (
      <div class="kona-going kona-going--none">
        <button type="button" class="kona-going-set" onClick={pick}>
          Put highlights in a space
        </button>
      </div>
    );
  }

  return (
    <div class="kona-going">
      <span class="kona-going-label">Going to</span>
      <strong class="kona-going-name">{space.name}</strong>
      {space.people > 1 && (
        <span class="kona-going-people">{space.people} people</span>
      )}
      <button type="button" class="kona-going-change" onClick={pick}>
        Change
      </button>
    </div>
  );
}
