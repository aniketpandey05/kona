import { useEffect, useRef, useState } from 'preact/hooks';
import type { Mark } from '../../src/core/types';
import type { LibrarySource } from './source';

/**
 * The bytes of every kept picture on screen (18).
 *
 * Asked for one highlight at a time rather than read with the library,
 * because a library of two hundred highlights holding a hundred pictures
 * would be megabytes crossing the bridge on every read, for rows nobody has
 * scrolled to. Each one is asked for once and then held.
 *
 * Nothing is ever fetched from where the picture came from. Kona kept a copy
 * when it was marked precisely so that opening your library does not tell
 * that host what you kept (6, 18), and an `<img src>` pointing at the
 * original would undo the whole reason for storing it.
 */
export function usePictures(
  marks: Mark[],
  source: LibrarySource | null,
  /** Goes up when pictures have arrived all at once, which a restore does. */
  arrivals = 0,
): Map<string, string> {
  const [kept, setKept] = useState<Map<string, string>>(new Map());
  /**
   * What has already been asked for, kept in a ref rather than read off the
   * state the effect closed over. The state is what the rows render from; this
   * is what stops a second ask, and the two want different lifetimes.
   *
   * Nothing there is an answer too, and holds until pictures arrive: the words
   * of a restored highlight are on the screen before its picture is in, and a
   * row that asked then would say the site refused it until the next reload.
   */
  const asked = useRef(new Set<string>());
  const empty = useRef(new Set<string>());
  useEffect(() => {
    for (const id of empty.current) asked.current.delete(id);
    empty.current.clear();
  }, [arrivals]);

  const wanted = marks
    .filter((mark) => mark.image?.kept)
    .map((mark) => mark.id)
    .join(' ');

  useEffect(() => {
    if (!source) return;
    let stopped = false;
    const ids = wanted ? wanted.split(' ') : [];
    void (async () => {
      for (const id of ids) {
        if (stopped) return;
        // Asked for once. A re-read of the library must not fetch again for a
        // picture that has not changed.
        if (asked.current.has(id)) continue;
        asked.current.add(id);
        const data = await source.image(id).catch(() => null);
        if (data) setKept((current) => new Map(current).set(id, data));
        else empty.current.add(id);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [wanted, source, arrivals]);

  return kept;
}
