import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FREE_SPACE_LIMIT, roomForSpace } from '../../src/core/archive';
import { titleFor } from '../../src/core/capture';
import { linkToMark } from '../../src/core/link';
import { CAN_BUY, NOT_YET } from '../../src/core/plans';
import { siteLabel } from '../../src/core/sites';
import {
  addLink,
  createSpace,
  inOrder,
  moveSpace,
  removeLink,
  labelSpace,
  removeMark as takeOutOfSpace,
  rename,
  samePage,
  setNote,
  unlabelSpace,
  type Space,
} from '../../src/core/spaces';
import type { Mark } from '../../src/core/types';
import { Passage } from '../../src/design/Passage';
import type { LibrarySource } from './source';

/**
 * Spaces, as decision 20 settled them.
 *
 * **A space is a place to put highlights together. That is the whole of it.**
 * Findings and the write-up left the definitions entirely, a finding was only
 * ever a highlight with a note on it, and the write-up was a second way to
 * make the page 3d already provides. So what is here is the gathering, its
 * question, and its note, and nothing that grew on top.
 *
 * Why a space needs to exist, in one line: the library is organised by page,
 * so highlights about one topic read across five pages sit in five places. A
 * space is where they sit in one.
 *
 * Taking something out of a space is the third verb and the gentlest thing in
 * the product: out of this space, still in the library, still in every other
 * space, so it is the easiest thing here to reach.
 */
interface Props {
  source: LibrarySource;
  spaces: Space[];
  marks: Mark[];
  onChanged: () => void;
  openId: string | null;
  onOpen: (id: string | null) => void;
}

export function SpacesView({ source, spaces, marks, onChanged, openId, onOpen }: Props) {
  const open = spaces.find((each) => each.id === openId) ?? null;

  /**
   * One edit to a space, made to the copy that is stored now.
   *
   * A space is saved whole, and the one on the screen was read a while ago:
   * before a highlight was filed into it from an article in the next window,
   * or a folder brought in a colleague's. Saving that one back with a label on
   * it took those out again without a word. So what is kept here is the change
   * and never the copy. One that has since been deleted stays deleted.
   */
  const edit = async (id: string, change: (space: Space) => Space) => {
    const now = (await source.spaces()).find((each) => each.id === id);
    const next = now && change(now);
    if (next && next !== now) await source.saveSpace(next);
    onChanged();
  };

  return open ? (
    <OneSpace
      // A note half written belongs to the space it was being written in.
      key={open.id}
      space={open}
      marks={marks}
      onBack={() => onOpen(null)}
      edit={(change) => edit(open.id, change)}
      goTo={source.open}
    />
  ) : (
    <AllSpaces spaces={spaces} onOpen={onOpen} onChanged={onChanged} source={source} />
  );
}

function AllSpaces({
  spaces,
  onOpen,
  onChanged,
  source,
}: {
  spaces: Space[];
  onOpen: (id: string) => void;
  onChanged: () => void;
  source: LibrarySource;
}) {
  // 1e: the order of your spaces is yours, the way the order of highlights
  // already is. Spaces made before there was a position sort after the ones
  // that have one, newest first, which is where they were.
  const ordered = useMemo(() => inOrder(spaces), [spaces]);
  const [goingToDelete, setGoingToDelete] = useState<string | null>(null);

  const move = async (id: string, by: -1 | 1) => {
    for (const space of moveSpace(await source.spaces(), id, by)) await source.saveSpace(space);
    onChanged();
  };

  const remove = async (id: string) => {
    await source.removeSpace(id);
    setGoingToDelete(null);
    onChanged();
  };
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [question, setQuestion] = useState('');
  // No entitlement system yet, so everybody is Free.
  const pro = false;
  const room = roomForSpace(spaces.length, pro);

  const make = async () => {
    if (!name.trim() || !room) return;
    const space = createSpace(name.trim(), question.trim() || undefined);
    await source.saveSpace(space);
    setNaming(false);
    setName('');
    setQuestion('');
    onChanged();
    onOpen(space.id);
  };

  return (
    <>
      <div class="lib-head">
        <h1>Spaces</h1>
        <p>
          {pro
            ? 'The same highlights, gathered by what you want to find out.'
            : `${spaces.length} of ${FREE_SPACE_LIMIT}. The same highlights, gathered by what you want to find out.`}
        </p>
      </div>

      {/* 7: at the cap you delete a space or you pay. Kona itself never removes
          or hides anything, and the cap limits making rather than keeping.

          The paying half has nowhere to go yet, so Pro is named as what it is
          rather than offered. Somebody who has just been stopped is looking
          for the way out, and sending them to a checkout that does not exist
          is the worst place in the product to be caught promising. */}
      {!room && (
        <p class="lib-wall" role="status">
          Five is as many spaces as Free keeps. Delete one you have finished with, and nothing
          you have made goes away.{' '}
          {CAN_BUY ? 'Pro keeps as many as you like.' : `Keeping more is Pro, ${NOT_YET}.`}
        </p>
      )}

      {naming ? (
        <div class="sp-new">
          <label class="sp-field">
            <span>What is it called?</span>
            <input
              type="text"
              value={name}
              placeholder="Amoebas"
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <label class="sp-field">
            {/* Optional. Without one it is a shelf, which is a fine thing to be. */}
            <span>What is it trying to settle? Optional.</span>
            <input
              type="text"
              value={question}
              placeholder="How does an amoeba actually move?"
              onInput={(event) => setQuestion(event.currentTarget.value)}
            />
          </label>
          <div class="sp-actions">
            <button type="button" class="sp-do" disabled={!name.trim()} onClick={() => void make()}>
              Make it
            </button>
            <button type="button" class="sp-undo" onClick={() => setNaming(false)}>
              Not now
            </button>
          </div>
        </div>
      ) : (
        room && (
          <button type="button" class="sp-add" onClick={() => setNaming(true)}>
            New space
          </button>
        )
      )}

      {spaces.length === 0 ? (
        <p class="lib-none">
          No spaces yet. A space is where highlights about one topic sit
          together, however many pages they came from.
        </p>
      ) : (
        <ul class="sp-list">
          {ordered.map((space, at) => (
            <li key={space.id}>
              <button type="button" class="sp-card" onClick={() => onOpen(space.id)}>
                <span class="sp-card-name">{space.name}</span>
                {space.question && <span class="sp-card-question">{space.question}</span>}
                <span class="sp-card-count">
                  {space.markIds.length === 1 ? '1 highlight' : `${space.markIds.length} highlights`}
                  {space.links?.length ? ` · ${space.links.length} to read` : ''}
                  {space.labels?.length ? ` · ${space.labels.join(', ')}` : ''}
                </span>
              </button>
              <div class="sp-card-do">
                {/* By hand (1e). Two buttons rather than a drag, because a drag
                    needs a pointer and 2g already settled that nothing here may. */}
                <button
                  type="button"
                  class="sp-move"
                  aria-label={`Move ${space.name} up`}
                  disabled={at === 0}
                  onClick={() => void move(space.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="sp-move"
                  aria-label={`Move ${space.name} down`}
                  disabled={at === ordered.length - 1}
                  onClick={() => void move(space.id, 1)}
                >
                  ↓
                </button>
                {goingToDelete === space.id ? (
                  <>
                    {/* The only verb here that takes anything away, so it asks
                        once and says exactly what it costs: the highlights are
                        pointed at, not held, and they stay (20). */}
                    <span class="sp-sure">Delete it? The highlights stay in your library.</span>
                    <button type="button" class="sp-undo" onClick={() => void remove(space.id)}>
                      Delete the space
                    </button>
                    <button type="button" class="sp-undo" onClick={() => setGoingToDelete(null)}>
                      Keep it
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    class="lib-row-do"
                    onClick={() => setGoingToDelete(space.id)}
                  >
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function OneSpace({
  space,
  marks,
  onBack,
  edit,
  goTo,
}: {
  space: Space;
  marks: Mark[];
  onBack: () => void;
  edit: (change: (space: Space) => Space) => Promise<void>;
  goTo: LibrarySource['open'];
}) {
  /**
   * The note as it is being written, or null when nobody is writing it.
   *
   * Apart from the stored one because the list refreshes underneath, each time
   * anything anywhere is marked. Words being typed have to survive that, and a
   * note changed somewhere else has to turn up here when they are not.
   */
  const [draft, setDraft] = useState<string | null>(null);
  const writing = useRef(false);
  const before = useRef('');
  useEffect(() => {
    if (!writing.current) setDraft(null);
  }, [space.note]);
  const [link, setLink] = useState('');
  const [label, setLabel] = useState('');

  // A space points at highlights; the highlight stays in the library and stays
  // one highlight. Nothing is copied and nothing is moved.
  const held = useMemo(() => {
    const byId = new Map(marks.map((mark) => [mark.id, mark]));
    return space.markIds.map((id) => byId.get(id)).filter((mark): mark is Mark => !!mark);
  }, [space, marks]);

  /**
   * A link whose page already has a highlight in this space has been read, and
   * says so rather than sitting in the list looking like work still to do.
   */
  const links = useMemo(
    () =>
      (space.links ?? []).map((each) => ({
        ...each,
        read: held.some((mark) => samePage(mark.url, each.url)),
      })),
    [space.links, held],
  );

  const write = (text: string) => {
    if (draft === null) before.current = space.note ?? '';
    setDraft(text);
  };

  const saveNote = async () => {
    writing.current = false;
    if (draft === null) return;
    // Typed and put back as it was, which is not a change to write over one
    // that may have arrived in the meantime.
    if (draft === before.current) {
      setDraft(null);
      return;
    }
    before.current = draft;
    await edit((current) => setNote(current, draft));
  };

  const keepLink = async () => {
    const url = link.trim();
    if (!url) return;
    // A bare host typed without a scheme is still a page somebody meant.
    const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    await edit((current) => addLink(current, full));
    setLink('');
  };

  return (
    <>
      <button type="button" class="sp-back" onClick={onBack}>
        ← All spaces
      </button>

      <div class="lib-head">
        <h1>{space.name}</h1>
        {space.question && <p>{space.question}</p>}
      </div>

      {/* Its own labels, working the way a highlight's tags do and never mixed
          with them: a tag says something about a passage, a label says
          something about a project (1e, 1c). */}
      <div class="sp-labels">
        {(space.labels ?? []).map((each) => (
          <span class="sp-label" key={each}>
            {each}
            <button
              type="button"
              aria-label={`Take the label ${each} off this space`}
              onClick={() => void edit((current) => unlabelSpace(current, each))}
            >
              ×
            </button>
          </span>
        ))}
        <input
          class="sp-label-add"
          type="text"
          value={label}
          placeholder={(space.labels ?? []).length ? 'Another label…' : 'Add a label…'}
          aria-label="Add a label to this space"
          onInput={(event) => setLabel(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !label.trim()) return;
            void edit((current) => labelSpace(current, label)).then(() => setLabel(''));
          }}
        />
      </div>

      {/* The note is where a conclusion goes. Nothing in a space is required,
          and a space holding a question and twelve highlights with nothing
          concluded is a finished and perfectly good space (1d). */}
      <label class="sp-field sp-note">
        <span>Anything else worth saying about this space</span>
        <textarea
          rows={2}
          value={draft ?? space.note ?? ''}
          placeholder="Optional"
          onFocus={() => (writing.current = true)}
          onInput={(event) => write(event.currentTarget.value)}
          onBlur={() => void saveNote()}
        />
      </label>

      {held.length === 0 ? (
        <p class="lib-none">
          Nothing gathered here yet. Set this space in the panel while you read
          and what you mark lands here as well as in your library.
        </p>
      ) : (
        <ul class="lib-list">
          {held.map((mark) => (
            <li key={mark.id} class="lib-row">
              <div class="lib-row-body">
                <Passage
                  color={mark.color}
                  text={mark.label || mark.snapshot}
                  note={mark.note}
                  href={linkToMark(mark)}
                  onOpen={goTo && (() => goTo(mark))}
                />
                <p class="lib-row-where">
                  <span class="lib-row-src">
                    {siteLabel(mark)}
                    {mark.landing === 'lost' && <span class="lib-lost"> · page has changed</span>}
                  </span>
                  {/* The gentlest of the three verbs, and so the easiest to
                      reach: out of this space, still in the library, still in
                      every other space (20). */}
                  <span class="lib-row-acts">
                    <button
                      type="button"
                      class="lib-row-do"
                      onClick={() => void edit((current) => takeOutOfSpace(current, mark.id))}
                    >
                      Remove from this space
                    </button>
                  </span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* 20: a workspace may hold a page you have not read yet. Bare links live
          in spaces and never in the library, because the library is passages
          and a bookmark put there is clutter nobody chose. This shows as what
          it is, an invitation to read, not a passage you kept. */}
      <section class="sp-reading">
        <h2>To read</h2>
        <div class="sp-reading-add">
          <input
            class="set-input"
            type="url"
            value={link}
            placeholder="Paste a page you want to read for this"
            aria-label="A page to read"
            onInput={(event) => setLink(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void keepLink();
            }}
          />
          <button type="button" class="sp-undo" disabled={!link.trim()} onClick={() => void keepLink()}>
            Keep it to read
          </button>
        </div>
        {links.length === 0 ? (
          <p class="set-quiet">
            Nothing waiting. A page kept here is one you have found and not read
            yet; once you highlight something on it, it is a passage like any
            other and this list says so.
          </p>
        ) : (
          <ul class="sp-links">
            {links.map((each) => (
              <li key={each.url} class={each.read ? 'sp-link sp-link--read' : 'sp-link'}>
                <a href={each.url} target="_blank" rel="noopener">
                  {titleFor(each.url, each.title)}
                </a>
                <span class="sp-link-where">{hostOf(each.url)}</span>
                {each.read && <span class="sp-link-read">read</span>}
                <button
                  type="button"
                  class="lib-row-do"
                  onClick={() => void edit((current) => removeLink(current, each.url))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Where a page lives, said once beside what it is called. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export { rename };
