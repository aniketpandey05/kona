import { useEffect, useRef, useState } from 'preact/hooks';
import { createBackup, readBackup } from '../../src/core/backup';
import { toMarkdown } from '../../src/core/markdown';
import type { Space } from '../../src/core/spaces';
import type { Theme } from '../../src/core/theme';
import type { Mark } from '../../src/core/types';
import type { FolderSyncControls } from '../../src/ui/useFolderSync';
import { canInstall, inOwnWindow, install, isApple, watchInstall } from './install';
import { importMarks, importSpaces } from './storage';
import { loadScope } from './storage';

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
 * Folder sync is the other half of the same thought. There is no server yet,
 * so a folder you already sync is how a library reaches a second device, and
 * it is driven by hand rather than pretending to be the real thing.
 */
interface Props {
  marks: Mark[];
  spaces: Space[];
  onChanged: () => void;
  /**
   * The one folder sync, made by the library and handed down.
   *
   * Not made here: the hook runs a pass on a timer and allows one at a time,
   * so a second copy would mean two passes writing what the other had not
   * read. The Settings row in the nav needs the same state to be able to say
   */
  sync: FolderSyncControls;
  /** The desktop tray's "sync now", handed a function to call. */
  syncOnDemand?: (run: () => void) => void;
  /**
   * The theme, owned by the library because the switch is in its header now.
   * Held in one place or the chips here and that button would disagree.
   */
  theme: Theme;
  onTheme: (theme: Theme) => void;
  /** Whether the extension is on this machine, which decides one offer. */
  extension: boolean;
}

export function Settings({
  marks,
  spaces,
  onChanged,
  sync,
  syncOnDemand,
  theme,
  onTheme,
  extension,
}: Props) {
  const [said, setSaid] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // 24: the browser only lets you offer this where it has said you may,
  // and it withdraws the offer the moment it is taken.
  const [offered, setOffered] = useState(canInstall());
  useEffect(() => watchInstall(() => setOffered(canInstall())), []);
  const inApp = inOwnWindow();

  const say = (message: string) => {
    setSaid(message);
    setTimeout(() => setSaid(null), 4000);
  };

  const download = (text: string, filename: string, type: string) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const today = new Date().toISOString().slice(0, 10);

  const exportBackup = () =>
    download(
      createBackup(marks, spaces),
      `kona-${today}.json`,
      'application/json',
    );

  const exportReadable = () => download(toMarkdown(marks), `kona-${today}.md`, 'text/markdown');

  const onImport = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen) return;
    try {
      const backup = readBackup(await chosen.text());
      const marksIn = await importMarks(backup.marks);
      const spacesIn = await importSpaces(backup.spaces ?? []);
      const parts = [];
      if (marksIn.added) parts.push(`${marksIn.added} highlights`);
      if (spacesIn.added) parts.push(`${spacesIn.added} spaces`);
      say(parts.length ? `Brought in ${parts.join(' and ')}.` : 'Everything was already here.');
      onChanged();
    } catch {
      // 14a: Kona reads its own export and says so plainly about anything else,
      // rather than half-importing a file it does not understand.
      say('That is not a Kona backup. Kona reads the file it wrote.');
    }
  };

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
          <button type="button" class="sp-do" onClick={exportBackup}>
            Download a backup
          </button>
          <button type="button" class="sp-undo" onClick={exportReadable}>
            Download it readable
          </button>
          <button type="button" class="sp-undo" onClick={() => file.current?.click()}>
            Read a backup in
          </button>
        </div>
        <p class="set-quiet">
          The backup reads back in and restores everything. The readable one is
          Markdown, for keeping your work whether or not Kona is still here.
        </p>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => void onImport(event)}
        />
      </section>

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
              Screen. It opens like an app, works offline, and text can be
              shared straight into it.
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

      <FolderSync onChanged={onChanged} say={say} sync={sync} syncOnDemand={syncOnDemand} />
    </>
  );
}

/**
 * Syncing through a folder you already sync.
 *
 * Not the sync of decision 6: that is hosted, encrypted and Pro, and it does
 * not exist yet. This is the other thing DEFINITIONS names and keeps separate:
 * *syncing through a folder you own, or a file you carry between machines, is
 * a different thing and is not this.* It is driven by hand and says so.
 *
 * Kept because it is how a Free library reaches a second device today, and
 * taking it away before the real one exists would leave nothing in its place.
 */
function FolderSync({
  onChanged,
  say,
  sync,
  syncOnDemand,
}: {
  onChanged: () => void;
  say: (m: string) => void;
  sync: FolderSyncControls;
  syncOnDemand?: (run: () => void) => void;
}) {
  const state = sync.state;

  // The tray asks for a pass; the screen is what knows how to do one.
  useEffect(() => {
    syncOnDemand?.(() => void sync.now().then(() => onChanged()));
  }, [syncOnDemand]);

  return (
    <section class="set-section">
      <h2>A folder you already sync</h2>
      <p class="set-quiet">
        Not the hosted sync, which does not exist yet. This writes your library
        into a folder on this machine, so anything that already keeps that
        folder in step, a drive or a shared folder, carries it to your other
        devices. You run it; it does not run itself.
      </p>

      {state.kind === 'unsupported' && (
        <p class="lib-none">
          This browser cannot pick a folder. Firefox and Safari have not shipped
          it, so on those the backup file is the way across.
        </p>
      )}

      {state.kind === 'off' && (
        <div class="set-row">
          <button
            type="button"
            class="sp-do"
            onClick={() => void sync.connect(loadScope()).then(() => onChanged())}
          >
            Choose a folder
          </button>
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

      {state.kind === 'on' && (
        <>
          <p class="set-quiet">
            Using <strong>{state.name}</strong>
            {state.at ? ` · last run ${new Date(state.at).toLocaleString()}` : ' · not run yet'}
          </p>
          {/* 23: a sync that failed is the one thing Kona speaks up about. */}
          {state.trouble && (
            <p class="set-trouble" role="status">
              {state.trouble}
            </p>
          )}
          <div class="set-row">
            <button
              type="button"
              class="sp-do"
              disabled={state.busy}
              onClick={() => void sync.now().then(() => { onChanged(); say('Run.'); })}
            >
              {state.busy ? 'Running…' : 'Run it now'}
            </button>
            <button type="button" class="sp-undo" onClick={() => void sync.disconnect()}>
              Stop using it
            </button>
          </div>
        </>
      )}
    </section>
  );
}
