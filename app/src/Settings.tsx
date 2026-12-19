import { useEffect, useRef, useState } from 'preact/hooks';
import { createBackup, readBackup, type Restored } from '../../src/core/backup';
import { toMarkdown } from '../../src/core/markdown';
import { originOf, type Space } from '../../src/core/spaces';
import { EVERYTHING, type Scope } from '../../src/core/sync';
import type { Theme } from '../../src/core/theme';
import type { Mark } from '../../src/core/types';
import type { FolderSyncControls } from '../../src/ui/useFolderSync';
import { UPDATE_KONA } from './bridge';
import { canInstall, inOwnWindow, install, isApple, watchInstall } from './install';
import { bringIn, leftBehind, type Arrived, type LeftBehind, type LibrarySource } from './source';

/**
 * Settings: what you keep, and where it goes.
 *
 * **Export is the part that matters most, and 6 is why.** If the server cannot
 * read your library, and you lose every device and the recovery phrase, then
 * the data is genuinely gone, Kona says so plainly rather than pretending
 * otherwise. A file you keep is therefore *the only backup that exists*.
 * End-to-end encryption turns export from a courtesy into a safety feature,
 * and nothing that is a safety feature goes behind a tier. So it is free, on
 * every tier, always reachable, and in two formats because they answer two
 * different fears:
 *
 * - **A backup**, which can be read back in, so a library survives a lost
 *   phrase.
 * - **Something readable**, for *I want my work even if Kona dies*.
 *
 * Both of those go through the library's source, like every other write. For a
 * while a restore went to this page's own storage whatever the library was
 * reading, so with the extension installed it said *Brought in 412 highlights*
 * and the list beside it stayed empty. Now it reads the library again when it
 * is done and says what is in it, which cannot be true by accident.
 *
 * Folder sync is the other half of the same thought. There is no server yet,
 * so a folder you already sync is how a library reaches a second device.
 */
interface Props {
  marks: Mark[];
  spaces: Space[];
  /** Null until the library knows where it is reading from. */
  source: LibrarySource | null;
  onChanged: () => void | Promise<void>;
  /** Pictures came in, so the rows that had none should ask again. */
  onPictures?: () => void;
  onBackedUp?: () => void;
  /**
   * The one folder sync, made by the library and handed down.
   *
   * Not made here: the hook runs a pass on a timer and allows one at a time,
   * so a second copy would mean two passes writing what the other had not
   * read. The Settings row in the nav needs the same state to be able to say
   * that it stopped.
   */
  sync: FolderSyncControls;
  /**
   * The theme, owned by the library because the switch is in its header now.
   * Held in one place or the chips here and that button would disagree.
   */
  theme: Theme;
  onTheme: (theme: Theme) => void;
}

const some = (count: number, one: string, more = `${one}s`) =>
  `${count.toLocaleString()} ${count === 1 ? one : more}`;

/** *a*, *a and b*, *a, b and c*. */
const listed = (parts: readonly string[]) =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

/** What went in, said from what the library holds afterwards. */
async function outcome(
  source: LibrarySource,
  asked: Pick<Restored, 'marks' | 'unread'>,
  arrived: Arrived,
): Promise<string> {
  const [marks, spaces] = await Promise.all([source.marks(), source.spaces()]);
  const there = new Set(marks.map((mark) => mark.id));
  const missing = asked.marks.filter((mark) => !there.has(mark.id)).length;

  const { added, updated } = arrived.marks;
  const news = [
    added > 0 ? `${some(added, 'highlight')} came in` : '',
    updated > 0 ? `${some(updated, 'highlight')} had a newer copy in it` : '',
    arrived.spaces.added > 0 ? `${some(arrived.spaces.added, 'space')} came in` : '',
    arrived.spaces.updated > 0 ? `${some(arrived.spaces.updated, 'space')} gained something` : '',
    arrived.pens > 0 ? `${some(arrived.pens, 'pen')} went in your case` : '',
  ].filter(Boolean);

  return [
    news.length > 0 ? `${listed(news)}.` : 'Everything in it was already here.',
    `Your library now holds ${some(marks.length, 'highlight')} and ${some(spaces.length, 'space')}.`,
    missing > 0 ? `${some(missing, 'highlight')} did not arrive. Keep the file and try again.` : '',
    asked.unread
      ? `${some(asked.unread, 'entry', 'entries')} in the file could not be read and stayed out.`
      : '',
    arrived.lost > 0 ? `${some(arrived.lost, 'picture')} could not be kept. Their words are in.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function Settings({
  marks,
  spaces,
  source,
  onChanged,
  onPictures,
  onBackedUp,
  sync,
  theme,
  onTheme,
}: Props) {
  // Left up until the next thing is done. It was four seconds, which is not
  // long enough to read what a restore did and is the only place it is said.
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // 24: the browser only lets you offer this where it has said you may,
  // and it withdraws the offer the moment it is taken.
  const [offered, setOffered] = useState(canInstall());
  useEffect(() => watchInstall(() => setOffered(canInstall())), []);
  const inApp = inOwnWindow();
  const extension = source?.kind === 'extension';

  const [behind, setBehind] = useState<LeftBehind | null>(null);
  useEffect(() => {
    if (source) void leftBehind(source).then(setBehind);
  }, [source, marks]);

  const pictures = marks.filter((mark) => mark.image?.kept).length;

  const download = (text: string, filename: string, type: string) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    // Not at once: a large one is still being read out of memory by then.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const today = new Date().toISOString().slice(0, 10);

  /** One thing at a time, and whatever goes wrong is said. */
  const doing = async (work: (from: LibrarySource) => Promise<string>) => {
    if (!source || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      setSaid(await work(source));
    } catch (error) {
      setSaid(error instanceof Error && error.message ? error.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };

  const exportBackup = () =>
    doing(async (from) => {
      // Read now rather than taken from the screen: the file is the one thing
      // that has to hold what is there and not what was drawn.
      const [all, held, pens] = [await from.marks(), await from.spaces(), await from.pens()];
      const kept: Record<string, string> = {};
      let unread = 0;
      // One at a time, for the reason the list asks for them that way.
      for (const mark of all) {
        if (!mark.image?.kept) continue;
        const data = await from.image(mark.id).catch(() => null);
        if (data) kept[mark.id] = data;
        else unread += 1;
      }
      download(
        createBackup(all, held, [], { pens, pictures: kept }),
        `kona-${today}.json`,
        'application/json',
      );
      onBackedUp?.();
      const inIt = listed([
        some(all.length, 'highlight'),
        some(held.length, 'space'),
        some(pens.length, 'pen'),
        some(Object.keys(kept).length, 'picture'),
      ]);
      const without = `${some(unread, 'picture')} could not be read and ${unread === 1 ? 'is' : 'are'} not in it.`;
      return `The backup holds ${inIt}.${unread > 0 ? ` ${without}` : ''}`;
    });

  const exportReadable = () => download(toMarkdown(marks), `kona-${today}.md`, 'text/markdown');

  const takeIn = (text: string) =>
    doing(async (from) => {
      // 14a: Kona reads its own export and says so plainly about anything else,
      // rather than half-importing a file it does not understand.
      let backup: Restored;
      try {
        backup = readBackup(text);
      } catch {
        return 'That is not a Kona backup. Kona reads the file it wrote.';
      }
      if (!from.restore) return UPDATE_KONA;
      const arrived = await from.restore(backup);
      await onChanged();
      if (arrived.pictures > 0) onPictures?.();
      return outcome(from, backup, arrived);
    });

  const onImport = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const chosen = input.files?.[0];
    input.value = '';
    if (chosen) await takeIn(await chosen.text());
  };

  const bringThemIn = () =>
    doing(async (from) => {
      const wanted = await leftBehind(from);
      const arrived = await bringIn(from);
      if (!arrived) return UPDATE_KONA;
      await onChanged();
      if (arrived.pictures > 0) onPictures?.();
      return outcome(from, wanted, arrived);
    });

  return (
    <>
      <div class="lib-head">
        <h1>Settings</h1>
        <p>What you keep, and where it goes.</p>
      </div>

      {said && (
        <p class="set-said" role="status">
          {said}
        </p>
      )}

      <section class="set-section">
        <h2>Your copy of everything</h2>
        <p class="lib-none">
          Kona cannot read your library, so if you lose every device the data is
          gone. A file you keep is the only backup there is. Free, always, on
          every tier.
        </p>
        <div class="set-row">
          <button
            type="button"
            class="sp-do"
            disabled={busy || !source}
            onClick={() => void exportBackup()}
          >
            {busy ? 'One moment…' : 'Download a backup'}
          </button>
          <button type="button" class="sp-undo" onClick={exportReadable}>
            Download it readable
          </button>
          <button
            type="button"
            class="sp-undo"
            disabled={busy || !source?.restore}
            onClick={() => file.current?.click()}
          >
            Read a backup in
          </button>
        </div>
        {extension && !source.restore && (
          <p class="set-trouble">
            The Kona extension in this browser is too old to read a backup in.{' '}
            {UPDATE_KONA}
          </p>
        )}
        <p class="set-quiet">
          The backup holds your highlights with their notes, tags and colours,
          your spaces, your pens, and{' '}
          {pictures === 0
            ? 'any picture you keep'
            : pictures === 1
              ? 'the picture you kept'
              : `the ${pictures.toLocaleString()} pictures you kept`}
          . Which sites Kona may run on is not in it, and neither is the theme. Reading one in
          adds to what is here and never replaces anything newer. The readable one is Markdown,
          without the pictures, for keeping your work whether or not Kona is still here.
        </p>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => void onImport(event)}
        />
      </section>

      {behind && behind.marks.length + behind.spaces.length > 0 && (
        <section class="set-section">
          <h2>Kept by this page</h2>
          <p class="set-quiet">
            This page has{' '}
            {listed(
              [
                behind.marks.length > 0 ? some(behind.marks.length, 'highlight') : '',
                behind.spaces.length > 0 ? some(behind.spaces.length, 'space') : '',
              ].filter(Boolean),
            )}{' '}
            of its own that the Kona extension does not have, so your library is not showing them.
            They are from before the extension was here, or from a backup read in by an older Kona.
          </p>
          <div class="set-row">
            <button
              type="button"
              class="sp-do"
              disabled={busy || !source?.restore}
              onClick={() => void bringThemIn()}
            >
              Bring them in
            </button>
          </div>
          {!source?.restore && <p class="set-quiet">{UPDATE_KONA}</p>}
        </section>
      )}

      <section class="set-section">
        <h2>Appearance</h2>
        <p class="set-quiet">
          Light and dark are one click, from the switch in the header. This is
          where you hand the choice back to your system. Kona's own pages, the
          popup and the welcome page, keep their own choice, set from the
          popup: a web page's storage is not something an extension can read.
        </p>
        <div class="set-row">
          {(['system', 'light', 'dark'] as Theme[]).map((each) => (
            <button
              key={each}
              type="button"
              class={each === theme ? 'lib-chip lib-chip--on' : 'lib-chip'}
              aria-pressed={each === theme}
              onClick={() => onTheme(each)}
            >
              {each === 'system' ? 'Match the system' : each === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </section>

      {/* 24 keeps this an offer in one place rather than a banner, and the
          place used to be the account menu. With that gone, here: the
          screen that is already about what you keep and where it goes. It
          still disappears once taken, because the browser withdraws it.

          The whole section goes when there is nothing to offer, which is
          the ordinary case for anybody already installed and extended. */}
      {(!inApp || !extension) && (
        <section class="set-section">
          <h2>Kona where you read</h2>
          {!inApp && offered && (
            <>
              <p class="set-quiet">
                Its own window and a dock icon, instead of a tab to find.
              </p>
              <div class="set-row">
                <button type="button" class="sp-undo" onClick={() => void install()}>
                  Install Kona
                </button>
              </div>
            </>
          )}
          {!inApp && !offered && isApple() && (
            <p class="set-quiet">
              Put Kona on your home screen: tap Share, then Add to Home
              Screen. It opens like an app and works offline.
            </p>
          )}
          {!extension && (
            <p class="set-quiet">
              Only the extension can highlight, and this library reads what it
              keeps.{' '}
              <a href="https://aniketpandey05.github.io/kona/" target="_blank" rel="noopener">
                Get the extension
              </a>
              .
            </p>
          )}
        </section>
      )}

      <FolderSync
        marks={marks}
        spaces={spaces}
        sync={sync}
        outdated={extension && !source.sync}
      />
    </>
  );
}

/**
 * Syncing through a folder you already sync.
 *
 * Not the sync of decision 6: that is hosted, encrypted and Pro, and it does
 * not exist yet. This is the other thing DEFINITIONS names and keeps separate:
 * *syncing through a folder you own, or a file you carry between machines, is
 * a different thing and is not this.*
 *
 * Kept because it is how a Free library reaches a second device today, and
 * taking it away before the real one exists would leave nothing in its place.
 */
function FolderSync({
  marks,
  spaces,
  sync,
  outdated,
}: {
  marks: Mark[];
  spaces: Space[];
  sync: FolderSyncControls;
  /** The extension here cannot be synced, so nothing may say that it is. */
  outdated: boolean;
}) {
  const state = sync.state;
  const [changing, setChanging] = useState(false);
  const connected = state.kind === 'on' || state.kind === 'needs-choice' || state.kind === 'needs-permission';

  return (
    <section class="set-section">
      <h2>A folder you already sync</h2>
      <p class="set-quiet">
        Not the hosted sync, which does not exist yet. This writes one file into
        a folder on this machine, so anything that already keeps that folder in
        step, a drive or a shared folder, carries it to your other devices. It
        runs every few seconds while this library is open, and not at all while
        it is closed. It does not carry pictures: those are in the backup.
      </p>

      {state.kind === 'unsupported' ? (
        <p class="lib-none">
          This browser cannot pick a folder. Firefox and Safari have not shipped
          it, so on those the backup file is the way across.
        </p>
      ) : outdated ? (
        <p class="set-trouble">
          {connected && (
            <>
              Nothing is being written to <strong>{state.name}</strong>.{' '}
            </>
          )}
          {UPDATE_KONA}
        </p>
      ) : (
        <>
          {state.kind === 'off' && (
            <div class="set-row">
              <button type="button" class="sp-do" onClick={() => void sync.connect()}>
                Choose a folder
              </button>
              <span class="set-quiet">You say what goes in it before anything does.</span>
            </div>
          )}

          {state.kind === 'needs-permission' && (
            <div class="set-row">
              <p class="set-quiet">
                The browser has forgotten its permission for <strong>{state.name}</strong>.
              </p>
              <button type="button" class="sp-do" onClick={() => void sync.reconnect()}>
                Allow it again
              </button>
            </div>
          )}

          {state.kind === 'needs-choice' && (
            <Carries
              name={state.name}
              scope={null}
              marks={marks}
              spaces={spaces}
              onChoose={(scope) => void sync.carry(scope)}
            />
          )}

          {state.kind === 'on' && (
            <>
              <p class="set-quiet">
                Using <strong>{state.name}</strong>
                {state.at ? ` · last run ${new Date(state.at).toLocaleString()}` : ' · not run yet'}
                {/* Beside the time, because a fresh time on an empty file is how
                    nobody noticed that it was one. */}
                {state.holds &&
                  ` · ${some(state.holds.marks, 'highlight')}, ${some(state.holds.spaces, 'space')}`}
              </p>
              {/* 23: a sync that failed is the one thing Kona speaks up about. */}
              {state.trouble && (
                <p class="set-trouble" role="status">
                  {state.trouble}
                </p>
              )}
              {changing ? (
                <Carries
                  name={state.name}
                  scope={state.scope}
                  marks={marks}
                  spaces={spaces}
                  onChoose={(scope) => {
                    setChanging(false);
                    void sync.carry(scope);
                  }}
                  onLeave={() => setChanging(false)}
                />
              ) : (
                <p class="set-quiet">
                  {carried(state.scope, spaces)} Everybody the folder is shared with can read it.
                </p>
              )}
              <div class="set-row">
                <button
                  type="button"
                  class="sp-do"
                  disabled={state.busy}
                  onClick={() => void sync.now()}
                >
                  {state.busy ? 'Running…' : 'Run it now'}
                </button>
                {!changing && (
                  <button type="button" class="sp-undo" onClick={() => setChanging(true)}>
                    Change what it carries
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}

      {connected && (
        <div class="set-row">
          <button type="button" class="sp-undo" onClick={() => void sync.disconnect()}>
            Stop using it
          </button>
          <span class="set-quiet">The file stays in the folder as it is.</span>
        </div>
      )}
    </section>
  );
}

function carried(scope: Scope, spaces: readonly Space[]): string {
  if (scope.kind === 'everything') return 'It carries everything you keep.';
  const names = spaces
    .filter((space) => scope.origins.includes(originOf(space)))
    .map((space) => space.name);
  if (names.length === 0) return 'It carries nothing of yours.';
  return `It carries ${listed(names)}, and only the highlights in ${names.length === 1 ? 'it' : 'them'}.`;
}

/**
 * What a folder may carry, asked before anything is written to it.
 *
 * Nothing is chosen to begin with. Kona cannot see who a folder is shared
 * with, *everything* is the answer that cannot be taken back, and a choice
 * that was already made when the screen opened is one nobody made.
 */
function Carries({
  name,
  scope,
  marks,
  spaces,
  onChoose,
  onLeave,
}: {
  name: string;
  scope: Scope | null;
  marks: Mark[];
  spaces: Space[];
  onChoose: (scope: Scope) => void;
  onLeave?: () => void;
}) {
  const [kind, setKind] = useState<Scope['kind'] | null>(scope?.kind ?? null);
  const [origins, setOrigins] = useState<ReadonlySet<string>>(
    new Set(scope?.kind === 'spaces' ? scope.origins : []),
  );
  const here = new Set(marks.map((mark) => mark.id));

  const tick = (origin: string) =>
    setOrigins((current) => {
      const next = new Set(current);
      if (!next.delete(origin)) next.add(origin);
      return next;
    });

  // None ticked is only an answer where there is something to take out again.
  const answered = kind === 'everything' || (kind === 'spaces' && (origins.size > 0 || !!scope));

  return (
    <fieldset class="set-carries">
      <legend>What may {name} carry?</legend>
      <p class="set-quiet">
        Everybody that folder is shared with can read what is in it, and Kona cannot see who that
        is. Nothing {scope ? 'changes' : 'is written'} until you choose.
      </p>
      <label class="set-carry">
        <input
          type="radio"
          name="kona-carries"
          checked={kind === 'everything'}
          onChange={() => setKind('everything')}
        />
        <span>
          Everything
          <small>
            Your {some(marks.length, 'highlight')} and {some(spaces.length, 'space')}, and whatever
            you keep next. For a folder only you can open.
          </small>
        </span>
      </label>
      <label class="set-carry">
        <input
          type="radio"
          name="kona-carries"
          checked={kind === 'spaces'}
          disabled={spaces.length === 0 && scope?.kind !== 'spaces'}
          onChange={() => setKind('spaces')}
        />
        <span>
          Only the spaces you tick
          <small>
            {spaces.length === 0
              ? 'You have no spaces yet.'
              : 'And only the highlights in them. For a folder you share.'}
          </small>
        </span>
      </label>
      {kind === 'spaces' && (
        <div class="set-carry-spaces">
          {spaces.map((space) => (
            <label class="set-carry" key={space.id}>
              <input
                type="checkbox"
                checked={origins.has(originOf(space))}
                onChange={() => tick(originOf(space))}
              />
              <span>
                {space.name}
                <small>{some(space.markIds.filter((id) => here.has(id)).length, 'highlight')}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      <div class="set-row">
        <button
          type="button"
          class="sp-do"
          disabled={!answered}
          onClick={() =>
            onChoose(kind === 'spaces' ? { kind: 'spaces', origins: [...origins] } : EVERYTHING)
          }
        >
          {scope ? 'Carry this from now on' : 'Start keeping it in step'}
        </button>
        {onLeave && (
          <button type="button" class="sp-undo" onClick={onLeave}>
            Leave it as it was
          </button>
        )}
      </div>
    </fieldset>
  );
}
