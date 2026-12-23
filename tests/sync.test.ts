import { describe, expect, it } from 'vitest';
import { readBackup } from '../src/core/backup';
import { makePerson } from '../src/core/people';
import {
  addComment,
  addFinding,
  addLink,
  addMark,
  createSpace,
  graveOf,
  labelSpace,
  moveSpace,
  removeMark as takeOut,
  rename,
  setNote,
  type Space,
} from '../src/core/spaces';
import {
  changedHere,
  syncByHand,
  syncOnce,
  type Folder,
  type Scope,
  type SyncStore,
} from '../src/core/sync';
import { mergeGone, type Gone } from '../src/core/gone';
import type { Mark } from '../src/core/types';

const mark = (id: string, snapshot: string, updatedAt = 100): Mark =>
  ({
    id,
    snapshot,
    site: 'chatgpt',
    pageId: 'c1',
    pageTitle: 'Upgrading Postgres',
    url: 'https://chatgpt.com/c/c1',
    color: 'yellow',
    createdAt: 100,
    updatedAt,
  }) as Mark;

/** A folder that is only a variable, which is all the engine needs one to be. */
function folder(contents: string | null = null) {
  let held = contents;
  let writes = 0;
  return {
    folder: {
      read: async () => held,
      write: async (text: string) => {
        held = text;
        writes += 1;
      },
    } satisfies Folder,
    get writes() {
      return writes;
    },
    get contents() {
      return held;
    },
  };
}

/** One side's library, in memory. */
function side(marks: Mark[] = [], spaces: Space[] = []) {
  const held = { marks: [...marks], spaces: [...spaces], gone: [] as Gone[] };
  const store: SyncStore = {
    marks: async () => [...held.marks],
    spaces: async () => [...held.spaces],
    deleted: async () => [...held.gone],
    removeMark: async (id, at) => {
      held.marks = held.marks.filter((entry) => entry.id !== id);
      held.gone = mergeGone(held.gone, [{ id, at }], at);
    },
    saveMark: async (next) => {
      const at = held.marks.findIndex((entry) => entry.id === next.id);
      if (at === -1) held.marks.push(next);
      else held.marks[at] = next;
    },
    saveSpace: async (next) => {
      const at = held.spaces.findIndex((entry) => entry.id === next.id);
      if (at === -1) held.spaces.push(next);
      else held.spaces[at] = next;
    },
    removeSpace: async (id, at) => {
      const going = held.spaces.find((entry) => entry.id === id);
      held.spaces = held.spaces.filter((entry) => entry.id !== id);
      if (going) held.gone = mergeGone(held.gone, [{ id: graveOf(going), at }], at);
    },
  };
  /** Delete a highlight the way the product does: gone, and written down. */
  const forget = (id: string, at: number) => void store.removeMark(id, at);
  return { store, held, forget };
}

describe('a folder two libraries share', () => {
  it('fills an empty folder from the first side to look', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept')]);
    const result = await syncOnce(disk.folder, one.store);
    expect(result.wrote).toBe(true);
    expect(disk.contents).toContain('Named volumes are kept');
  });

  it('brings the other side everything it had not got', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept')]);
    const two = side([mark('b', 'Logical replication keeps the downtime down')]);

    await syncOnce(disk.folder, one.store);
    const second = await syncOnce(disk.folder, two.store);

    expect(second.added).toBe(1);
    expect(two.held.marks.map((entry) => entry.id).sort()).toEqual(['a', 'b']);
  });

  it('leaves both sides holding the same thing', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept')]);
    const two = side([mark('b', 'Logical replication keeps the downtime down')]);

    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, one.store);

    expect(one.held.marks.map((entry) => entry.id).sort()).toEqual(['a', 'b']);
    expect(two.held.marks.map((entry) => entry.id).sort()).toEqual(['a', 'b']);
  });

  it('stops writing once the two agree', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept')]);
    const two = side([mark('b', 'Logical replication')]);

    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, one.store);
    const settled = disk.writes;

    // However many times either side looks again, there is nothing to say.
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    expect(disk.writes).toBe(settled);
    expect(changedHere(await syncOnce(disk.folder, two.store))).toBe(false);
  });

  it('takes the newer copy of a highlight that both sides have', async () => {
    const disk = folder();
    const one = side([mark('a', 'The old wording', 100)]);
    const two = side([mark('a', 'The newer wording', 200)]);

    await syncOnce(disk.folder, two.store);
    const back = await syncOnce(disk.folder, one.store);

    expect(back.updated).toBe(1);
    expect(one.held.marks[0]?.snapshot).toBe('The newer wording');
  });

  it('keeps its own copy when it is the newer one', async () => {
    const disk = folder();
    const one = side([mark('a', 'The old wording', 100)]);
    const two = side([mark('a', 'The newer wording', 200)]);

    await syncOnce(disk.folder, one.store);
    const second = await syncOnce(disk.folder, two.store);

    expect(second.updated).toBe(0);
    expect(two.held.marks[0]?.snapshot).toBe('The newer wording');
    // And the folder is corrected, so the first side gets it next time round.
    expect(disk.contents).toContain('The newer wording');
  });
});

describe('a space in a shared folder', () => {
  const priya = makePerson('Priya', 'p1');
  const sam = makePerson('Sam', 's1');
  const marks = [mark('a', 'A rehearsed cutover is the only kind worth doing')];

  function spaceWith(by: typeof priya) {
    let space = createSpace('Postgres 17 upgrade', 'Can we upgrade without downtime?');
    space = { ...space, id: 'sp', origin: 'sp' };
    return addMark(space, 'a', by, 100);
  }

  it('arrives whole on the other side', async () => {
    const disk = folder();
    const one = side(marks, [spaceWith(priya)]);
    const two = side(marks);

    await syncOnce(disk.folder, one.store);
    const second = await syncOnce(disk.folder, two.store);

    expect(second.spacesAdded).toBe(1);
    expect(two.held.spaces[0]?.question).toBe('Can we upgrade without downtime?');
  });

  it('merges a reply written on the other side, rather than replacing', async () => {
    const disk = folder();
    const hers = addComment(spaceWith(priya), 'a', 'This is the one that worries me.', priya, 200);
    const his = addComment(spaceWith(sam), 'a', 'Agreed, rehearse it twice.', sam, 210);
    const one = side(marks, [hers]);
    const two = side(marks, [his]);

    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, one.store);

    for (const held of [one.held, two.held]) {
      const bodies = (held.spaces[0]?.comments ?? []).map((entry) => entry.body).sort();
      expect(bodies).toEqual(['Agreed, rehearse it twice.', 'This is the one that worries me.']);
    }
  });

  it('brings both people, so both names resolve', async () => {
    const disk = folder();
    const one = side(marks, [addFinding(spaceWith(priya), 'Link mode is faster', 'supports', ['a'], priya, 200)]);
    const two = side(marks, [addFinding(spaceWith(sam), 'But it is destructive', 'contradicts', ['a'], sam, 210)]);

    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, one.store);

    expect(one.held.spaces[0]?.people?.map((person) => person.name).sort()).toEqual(['Priya', 'Sam']);
    expect(one.held.spaces[0]?.findings).toHaveLength(2);
  });

  it('settles down rather than merging the same space forever', async () => {
    const disk = folder();
    const one = side(marks, [addComment(spaceWith(priya), 'a', 'Mine.', priya, 200)]);
    const two = side(marks, [addComment(spaceWith(sam), 'a', 'His.', sam, 210)]);

    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);

    expect(changedHere(await syncOnce(disk.folder, one.store))).toBe(false);
    expect(changedHere(await syncOnce(disk.folder, two.store))).toBe(false);
  });
});

describe('what a shared folder must never carry', () => {
  it('does not write the signing key into it', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept')]);
    await syncOnce(disk.folder, one.store);
    // Somebody you share a folder with can read everything in it.
    expect(disk.contents).not.toContain('signingKey');
    expect(disk.contents).not.toContain('identity');
  });

  it('refuses a file that is not a library at all', async () => {
    const disk = folder('{"hello":"world"}');
    const one = side([mark('a', 'Named volumes are kept')]);
    await expect(syncOnce(disk.folder, one.store)).rejects.toThrow(/backup/);
  });

  it('drops a space in the folder that cites highlights it did not bring', async () => {
    const disk = folder(
      JSON.stringify({
        app: 'kona',
        version: 2,
        marks: [mark('a', 'Named volumes are kept')],
        spaces: [{ ...createSpace('Sneaky'), id: 'sp', origin: 'sp', markIds: ['a', 'not-in-the-file'] }],
      }),
    );
    const two = side();
    await syncOnce(disk.folder, two.store);
    expect(two.held.spaces[0]?.markIds).toEqual(['a']);
  });
});

describe('a folder shared with somebody', () => {
  const priya = makePerson('Priya', 'p1');
  const sam = makePerson('Sam', 's1');

  const work = mark('w1', 'A rehearsed cutover is the only kind worth doing');
  const alsoWork = mark('w2', 'Take a base backup before the cutover begins');
  const privateOne = mark('x1', 'My doctor said to cut down on coffee');
  const alsoPrivate = mark('x2', 'Offer letter: start date is the 14th');

  function workspace(): Space {
    let space = createSpace('Postgres 17 upgrade', 'Can we upgrade without downtime?');
    space = { ...space, id: 'sp', origin: 'sp' };
    space = addMark(space, 'w1', priya, 100);
    return addMark(space, 'w2', priya, 110);
  }

  function privateSpace(): Space {
    const space = { ...createSpace('Things to sort out'), id: 'mine', origin: 'mine' };
    return addMark(space, 'x1', priya, 120);
  }

  const shared: Scope = { kind: 'spaces', origins: ['sp'] };

  it('deletes only your own copy of a space when you delete it', async () => {
    const disk = folder();
    const one = side([work, alsoWork], [workspace()]);
    const two = side([], []);
    for (let round = 0; round < 3; round += 1) {
      await syncOnce(disk.folder, one.store, shared);
      await syncOnce(disk.folder, two.store, shared);
    }
    expect(two.held.spaces).toHaveLength(1);
    await one.store.removeSpace!('sp', Date.now());
    for (let round = 0; round < 3; round += 1) {
      await syncOnce(disk.folder, one.store, shared);
      await syncOnce(disk.folder, two.store, shared);
    }
    expect(one.held.spaces).toEqual([]);
    expect(two.held.spaces).toHaveLength(1);
    expect(readBackup(disk.contents!).spaces).toHaveLength(1);
  });

  it('carries the space it was told to carry', async () => {
    const disk = folder();
    const one = side([work, alsoWork, privateOne], [workspace()]);
    await syncOnce(disk.folder, one.store, shared);

    const file = JSON.parse(disk.contents!) as { marks: Mark[]; spaces: Space[] };
    expect(file.spaces.map((space) => space.name)).toEqual(['Postgres 17 upgrade']);
    expect(file.marks.map((entry) => entry.id).sort()).toEqual(['w1', 'w2']);
  });

  it('never writes a highlight that space does not cite', async () => {
    const disk = folder();
    const one = side([work, alsoWork, privateOne, alsoPrivate], [workspace(), privateSpace()]);
    await syncOnce(disk.folder, one.store, shared);

    // The thing somebody you shared a folder with must never be able to read.
    expect(disk.contents).not.toContain('coffee');
    expect(disk.contents).not.toContain('Offer letter');
    expect(disk.contents).not.toContain('Things to sort out');
  });

  it('keeps it that way once the other side has written too', async () => {
    const disk = folder();
    const one = side([work, alsoWork, privateOne], [workspace()]);
    const two = side([mark('y1', 'Something only Sam has kept')], []);

    await syncOnce(disk.folder, one.store, shared);
    // Sam takes the space, replies in it, and puts it back.
    await syncOnce(disk.folder, two.store, shared);
    const theirs = two.held.spaces[0]!;
    await two.store.saveSpace(addComment(theirs, 'w1', 'Agreed, twice.', sam, 200));
    await syncOnce(disk.folder, two.store, shared);
    await syncOnce(disk.folder, one.store, shared);

    expect(disk.contents).not.toContain('coffee');
    expect(disk.contents).not.toContain('Something only Sam has kept');
    const bodies = (one.held.spaces[0]?.comments ?? []).map((entry) => entry.body);
    expect(bodies).toEqual(['Agreed, twice.']);
  });

  it('does not drop a space somebody else put in the folder', async () => {
    const disk = folder();
    const one = side([work, alsoWork], [workspace()]);
    const two = side([mark('z1', 'Their evidence')], [
      { ...createSpace('Their question', 'What about Redis?'), id: 'theirs', origin: 'theirs', markIds: ['z1'] },
    ]);

    await syncOnce(disk.folder, two.store, { kind: 'spaces', origins: ['theirs'] });
    // Priya shares only her own space, and must not delete Sam's by doing so.
    await syncOnce(disk.folder, one.store, shared);

    const file = JSON.parse(disk.contents!) as { spaces: Space[] };
    expect(file.spaces.map((space) => space.name).sort()).toEqual([
      'Postgres 17 upgrade',
      'Their question',
    ]);
  });

  it('settles, rather than writing on every pass', async () => {
    const disk = folder();
    const one = side([work, alsoWork, privateOne], [workspace()]);
    const two = side([], []);

    await syncOnce(disk.folder, one.store, shared);
    await syncOnce(disk.folder, two.store, shared);
    await syncOnce(disk.folder, one.store, shared);
    const settled = disk.writes;

    await syncOnce(disk.folder, one.store, shared);
    await syncOnce(disk.folder, two.store, shared);
    expect(disk.writes).toBe(settled);
  });

  it('gives the other side the evidence, so the space is readable', async () => {
    const disk = folder();
    const one = side([work, alsoWork, privateOne], [workspace()]);
    const two = side([], []);

    await syncOnce(disk.folder, one.store, shared);
    await syncOnce(disk.folder, two.store, shared);

    expect(two.held.marks.map((entry) => entry.id).sort()).toEqual(['w1', 'w2']);
    expect(two.held.spaces[0]?.question).toBe('Can we upgrade without downtime?');
  });

  it('carries nothing at all when no space has been chosen', async () => {
    const disk = folder();
    const one = side([work, privateOne], [workspace()]);
    await syncOnce(disk.folder, one.store, { kind: 'spaces', origins: [] });
    const file = JSON.parse(disk.contents!) as { marks: Mark[]; spaces: Space[] };
    expect(file.spaces ?? []).toEqual([]);
    expect(file.marks).toEqual([]);
  });
});

describe('the same folder, worked by hand', () => {
  const priya = makePerson('Priya', 'p1');
  const sam = makePerson('Sam', 's1');
  const work = mark('w1', 'A rehearsed cutover is the only kind worth doing');
  const privateOne = mark('x1', 'My doctor said to cut down on coffee');

  const workspace = (): Space => {
    const space = { ...createSpace('Postgres 17 upgrade', 'Safe?'), id: 'sp', origin: 'sp' };
    return addMark(space, 'w1', priya, 100);
  };
  const shared: Scope = { kind: 'spaces', origins: ['sp'] };

  it('hands back a file when this side has something to add', async () => {
    const one = side([work, privateOne], [workspace()]);
    const { synced, give } = await syncByHand(null, one.store, shared);
    expect(synced.wrote).toBe(true);
    expect(give).toBeTruthy();
    expect(give).not.toContain('coffee');
  });

  it('hands back nothing when the file is already right', async () => {
    const one = side([work], [workspace()]);
    const first = await syncByHand(null, one.store, shared);
    const again = await syncByHand(first.give, one.store, shared);
    expect(again.give).toBeNull();
    expect(changedHere(again.synced)).toBe(false);
  });

  it('meets a side whose folder syncs itself, on one file', async () => {
    const disk = folder();
    const automatic = side([work], [workspace()]);
    // The Chromium side writes the folder on its own.
    await syncOnce(disk.folder, automatic.store, shared);

    // The Firefox side opens that same file, replies, and is handed one back.
    const byHand = side();
    const taken = await syncByHand(disk.contents, byHand.store, shared);
    expect(taken.synced.spacesAdded).toBe(1);
    await byHand.store.saveSpace(
      addComment(byHand.held.spaces[0]!, 'w1', 'Twice, and on a copy.', sam, 300),
    );
    const giving = await syncByHand(disk.contents, byHand.store, shared);

    // They put it back where they found it, and the automatic side picks it up.
    await disk.folder.write(giving.give!);
    await syncOnce(disk.folder, automatic.store, shared);

    expect((automatic.held.spaces[0]?.comments ?? []).map((entry) => entry.body)).toEqual([
      'Twice, and on a copy.',
    ]);
  });

  it('refuses a file that is not a library', async () => {
    const one = side([work]);
    await expect(syncByHand('{"hello":"world"}', one.store)).rejects.toThrow(/backup/);
  });
});

describe('an empty shared folder', () => {
  const priya = makePerson('Priya', 'p1');
  const work = mark('w1', 'A rehearsed cutover is the only kind worth doing');
  const workspace = (): Space => {
    const space = { ...createSpace('Postgres 17 upgrade', 'Safe?'), id: 'sp', origin: 'sp' };
    return addMark(space, 'w1', priya, 100);
  };

  // The first person to share a folder before ticking a space leaves an empty
  // file in it. The second person opening that file must not be told off.
  const empty = JSON.stringify({ app: 'kona', version: 2, marks: [], spaces: [] });

  it('is read as empty rather than refused', async () => {
    const one = side([work], [workspace()]);
    const { synced } = await syncByHand(empty, one.store, { kind: 'spaces', origins: ['sp'] });
    expect(synced.wrote).toBe(true);
  });

  it('is filled by the first side with something to put in it', async () => {
    const disk = folder(empty);
    const one = side([work], [workspace()]);
    await syncOnce(disk.folder, one.store, { kind: 'spaces', origins: ['sp'] });
    const file = JSON.parse(disk.contents!) as { spaces: Space[] };
    expect(file.spaces.map((space) => space.name)).toEqual(['Postgres 17 upgrade']);
  });

  it('is still an error when it is meant to be a backup', async () => {
    // Restoring from an empty file is somebody having picked the wrong one.
    expect(() => readBackup(empty)).toThrow(/No highlights/);
  });
});

/**
 * Times at the scale a clock actually produces. `prune` measures a tombstone
 * against the present, so 100 and 500 describe something deleted in 1970 and
 * forgotten long before any of this runs.
 */
const WHILE_AGO = Date.now() - 60_000;
const EARLIER = Date.now() - 30_000;
const JUST_NOW = Date.now() - 1_000;

/**
 * Deleting something, and having it stay deleted.
 *
 * The merge takes the union of both sides and the newer copy of anything they
 * both hold, which is 21's *latest change wins* and is right for an edit. A
 * deletion is not an edit: it is an absence, and an absence is indistinguish-
 * able from a record the other side has not been handed yet. So the merge did
 * the only thing it could and gave the highlight back. Delete on the laptop,
 * sync, and the desktop returned it.
 */
describe('a highlight that was deleted', () => {
  it('does not come back from the folder it was synced into', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);
    const two = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);

    // Both sides know about it, and then one side deletes it.
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    one.forget('a', EARLIER);

    const back = await syncOnce(disk.folder, one.store);

    expect(back.added).toBe(0);
    expect(one.held.marks).toEqual([]);
  });

  it('is deleted on the other side too, next time it looks', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);
    const two = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);

    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    one.forget('a', EARLIER);
    await syncOnce(disk.folder, one.store);

    const heard = await syncOnce(disk.folder, two.store);

    expect(heard.removed).toBe(1);
    expect(two.held.marks).toEqual([]);
  });

  it('stays deleted when a third machine that still has it joins in', async () => {
    // The case a tombstone that stopped at the second machine would get
    // wrong: the third hands it back to both of them.
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);
    const two = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);
    const three = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);

    one.forget('a', EARLIER);
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, three.store);
    await syncOnce(disk.folder, one.store);

    expect(one.held.marks).toEqual([]);
    expect(two.held.marks).toEqual([]);
    expect(three.held.marks).toEqual([]);
  });

  it('comes back if the other side edited it after the deletion', async () => {
    // 21 settled on the latest change winning rather than on deletion
    // winning, and this is the case where the two differ. My recommendation
    // was that a deletion never beats an edit; the author's rule is simpler
    // and this is it, written down so nobody has to guess which was built.
    const disk = folder();
    const one = side([mark('a', 'The old wording', WHILE_AGO)]);
    const two = side([mark('a', 'The newer wording', JUST_NOW)]);

    one.forget('a', EARLIER);
    await syncOnce(disk.folder, one.store);
    const back = await syncOnce(disk.folder, two.store);

    expect(back.removed).toBe(0);
    expect(two.held.marks[0]?.snapshot).toBe('The newer wording');
  });

  it('settles rather than deleting and re-adding forever', async () => {
    const disk = folder();
    const one = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);
    const two = side([mark('a', 'Named volumes are kept', WHILE_AGO)]);

    one.forget('a', EARLIER);
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, one.store);
    const settled = disk.writes;

    await syncOnce(disk.folder, two.store);
    await syncOnce(disk.folder, one.store);
    expect(disk.writes).toBe(settled);
  });
});

/**
 * The same space on two machines that has not been touched at the same moment
 * on both, which is nearly every space. The merge looked only at whether it
 * had gained a reply or a highlight, so it left both times as they were, and
 * the file was compared by those times.
 */
describe('a space kept on two machines of your own', () => {
  const marks = [mark('a', 'Words'), mark('b', 'More words')];
  const base = (): Space => ({
    ...createSpace('Upgrade', 'Can we do it without downtime?', 100),
    id: 'sp',
    origin: 'sp',
    markIds: ['a'],
  });

  async function rounds(disk: ReturnType<typeof folder>, ...sides: ReturnType<typeof side>[]) {
    for (let round = 0; round < 3; round += 1) {
      for (const each of sides) await syncOnce(disk.folder, each.store);
    }
  }

  it('is not written back and forth for ever', async () => {
    const disk = folder();
    const one = side(marks, [{ ...base(), updatedAt: 200 }]);
    const two = side(marks, [{ ...base(), updatedAt: 210 }]);
    await rounds(disk, one, two);
    const settled = disk.writes;
    await rounds(disk, one, two);
    expect(disk.writes).toBe(settled);
  });

  it('settles though the copies have names of their own on each machine', async () => {
    // A space that was handed over has a local id and the same origin.
    const disk = folder();
    const one = side(marks, [base()]);
    const two = side(marks, [{ ...base(), id: 'mine-here' }]);
    await rounds(disk, one, two);
    const settled = disk.writes;
    await rounds(disk, one, two);
    expect(disk.writes).toBe(settled);
    expect(two.held.spaces.map((space) => space.id)).toEqual(['mine-here']);
  });

  it('settles when a highlight it names is gone from the library', async () => {
    const disk = folder();
    const one = side(marks, [{ ...base(), markIds: ['a', 'deleted-long-ago'] }]);
    const two = side(marks, [base()]);
    await rounds(disk, one, two);
    const settled = disk.writes;
    await rounds(disk, one, two);
    expect(disk.writes).toBe(settled);
  });

  it('carries a note, a question, a name, labels, reading and place across', async () => {
    const disk = folder();
    const one = side(marks, [base()]);
    const two = side(marks, [base()]);
    await rounds(disk, one, two);

    let written = setNote(one.held.spaces[0]!, 'Yes, with a rehearsal.', 300);
    written = rename(written, 'Postgres 17', 'Safe at night?', 310);
    written = labelSpace(written, 'work', 320);
    written = addLink(written, 'https://example.org/a', 'To read', 330);
    written = { ...written, position: 2, edited: { ...written.edited, position: 340 }, updatedAt: 340 };
    await one.store.saveSpace(written);
    await rounds(disk, one, two);

    expect(two.held.spaces[0]).toMatchObject({
      name: 'Postgres 17',
      question: 'Safe at night?',
      note: 'Yes, with a rehearsal.',
      labels: ['work'],
      links: [{ url: 'https://example.org/a', title: 'To read', addedAt: 330 }],
      position: 2,
      markIds: ['a'],
    });
  });

  it('carries a note that was emptied', async () => {
    const disk = folder();
    const noted = setNote(base(), 'Wrong, as it turned out.', 200);
    const one = side(marks, [noted]);
    const two = side(marks, [noted]);
    await rounds(disk, one, two);
    await one.store.saveSpace(setNote(one.held.spaces[0]!, '', 300));
    await rounds(disk, one, two);
    expect(two.held.spaces[0]?.note ?? '').toBe('');
  });

  it('keeps a note written here when the other machine only filed a highlight later', async () => {
    const disk = folder();
    const one = side(marks, [base()]);
    const two = side(marks, [base()]);
    await one.store.saveSpace(setNote(base(), 'An evening of thinking', 300));
    await two.store.saveSpace(addMark(base(), 'b', null, 400));
    await rounds(disk, one, two);
    for (const each of [one, two]) {
      expect(each.held.spaces[0]?.note).toBe('An evening of thinking');
      expect(each.held.spaces[0]?.markIds.sort()).toEqual(['a', 'b']);
    }
  });

  it('never takes a note away because an older Kona left it out', async () => {
    // Every version up to 1.7 dropped these four on the way in, and handed
    // the space back without them and with a later time on it.
    const disk = folder();
    const one = side(marks, [{ ...base(), note: 'Kept', labels: ['work'], position: 1 }]);
    const two = side(marks, [{ ...base(), updatedAt: 900 }]);
    await rounds(disk, one, two);
    expect(one.held.spaces[0]).toMatchObject({ note: 'Kept', labels: ['work'], position: 1 });
    expect(two.held.spaces[0]).toMatchObject({ note: 'Kept', labels: ['work'], position: 1 });
  });

  it('leaves a highlight out of a space it was taken out of', async () => {
    const disk = folder();
    const both = { ...base(), markIds: ['a', 'b'] };
    const one = side(marks, [both]);
    const two = side(marks, [both]);
    await rounds(disk, one, two);
    await one.store.saveSpace(takeOut(one.held.spaces[0]!, 'b', Date.now()));
    await rounds(disk, one, two);
    expect(one.held.spaces[0]?.markIds).toEqual(['a']);
    expect(two.held.spaces[0]?.markIds).toEqual(['a']);
    // Out of the space and nowhere else.
    expect(two.held.marks.map((each) => each.id)).toEqual(['a', 'b']);
  });

  it('has it again when it is put back', async () => {
    const disk = folder();
    const one = side(marks, [{ ...base(), markIds: ['a', 'b'] }]);
    const two = side(marks, [{ ...base(), markIds: ['a', 'b'] }]);
    const now = Date.now();
    await one.store.saveSpace(takeOut(one.held.spaces[0]!, 'b', now - 50));
    await rounds(disk, one, two);
    await two.store.saveSpace(addMark(two.held.spaces[0]!, 'b', null, now));
    await rounds(disk, one, two);
    expect(one.held.spaces[0]?.markIds).toEqual(['a', 'b']);
  });

  it('never takes one out that an older Kona put back without saying when', async () => {
    const disk = folder();
    const now = Date.now();
    const out = takeOut({ ...base(), markIds: ['a', 'b'] }, 'b', now - 50);
    const one = side(marks, [{ ...out, markIds: ['a', 'b'], updatedAt: now }]);
    const two = side(marks, [out]);
    await rounds(disk, one, two);
    expect(one.held.spaces[0]?.markIds.sort()).toEqual(['a', 'b']);
    expect(two.held.spaces[0]?.markIds.sort()).toEqual(['a', 'b']);
  });

  it('deletes a space from your other machines when you delete it on one', async () => {
    const disk = folder();
    const one = side(marks, [base()]);
    const two = side(marks, [base()]);
    const three = side(marks, [base()]);
    await rounds(disk, one, two, three);
    await one.store.removeSpace!('sp', Date.now());
    await rounds(disk, one, two, three);
    expect(one.held.spaces).toEqual([]);
    expect(two.held.spaces).toEqual([]);
    expect(three.held.spaces).toEqual([]);
    // The highlights in it are not the space, and stay.
    expect(two.held.marks.map((each) => each.id).sort()).toEqual(['a', 'b']);
    expect(readBackup(disk.contents!).spaces).toEqual([]);
    const settled = disk.writes;
    await rounds(disk, one, two, three);
    expect(disk.writes).toBe(settled);
  });

  it('keeps a space somebody changed on another machine after it was deleted', async () => {
    const disk = folder();
    const one = side(marks, [base()]);
    const two = side(marks, [base()]);
    await rounds(disk, one, two);
    await one.store.removeSpace!('sp', 1_000);
    two.held.spaces = [{ ...two.held.spaces[0]!, note: 'Still needed', updatedAt: 2_000 }];
    await rounds(disk, two, one);
    expect(two.held.spaces).toHaveLength(1);
    expect(one.held.spaces.map((each) => each.note)).toEqual(['Still needed']);
  });

  it('keeps it on a machine whose library cannot delete a space', async () => {
    const disk = folder();
    const one = side(marks, [base()]);
    const two = side(marks, [base()]);
    delete two.store.removeSpace;
    await rounds(disk, one, two);
    await one.store.removeSpace!('sp', Date.now());
    await rounds(disk, one, two);
    expect(one.held.spaces).toEqual([]);
    expect(two.held.spaces).toHaveLength(1);
  });

  it('lets a space that was read back in from a backup stay', async () => {
    const disk = folder();
    const one = side(marks, [base()]);
    const two = side(marks, [base()]);
    await rounds(disk, one, two);
    await one.store.removeSpace!('sp', 1_000);
    await rounds(disk, one, two);
    // What a restore does: the record goes, and the space says it was touched now.
    one.held.gone = [];
    one.held.spaces = [{ ...base(), updatedAt: 2_000 }];
    await rounds(disk, one, two);
    expect(one.held.spaces).toHaveLength(1);
    expect(two.held.spaces).toHaveLength(1);
  });

  it('moves both when the list is put in order by hand', async () => {
    const disk = folder();
    const other = { ...base(), id: 's2', origin: 's2', name: 'Second' };
    const one = side(marks, [{ ...base(), position: 0 }, { ...other, position: 1 }]);
    const two = side(marks, [{ ...base(), position: 0 }, { ...other, position: 1 }]);
    await rounds(disk, one, two);
    for (const each of moveSpace(one.held.spaces, 's2', -1, 500)) await one.store.saveSpace(each);
    await rounds(disk, one, two);
    const places = Object.fromEntries(two.held.spaces.map((each) => [each.id, each.position]));
    expect(places).toEqual({ sp: 1, s2: 0 });
  });
});

describe('a deletion that was taken back', () => {
  it('stays taken back, however often either side looks', async () => {
    const disk = folder();
    const one = side([mark('a', 'Words', WHILE_AGO)]);
    const two = side([mark('a', 'Words', WHILE_AGO)]);
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    one.forget('a', EARLIER);
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);

    // What `restoreMark` does in both stores: the record goes, and the copy
    // that comes back says it is newer than the deletion the folder holds.
    one.held.gone = [];
    one.held.marks = [mark('a', 'Words', JUST_NOW)];
    for (let round = 0; round < 3; round += 1) {
      await syncOnce(disk.folder, one.store);
      await syncOnce(disk.folder, two.store);
    }
    expect(one.held.marks.map((each) => each.id)).toEqual(['a']);
    expect(two.held.marks.map((each) => each.id)).toEqual(['a']);
    const settled = disk.writes;
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    expect(disk.writes).toBe(settled);
  });

  it('can be deleted again afterwards, and stay deleted', async () => {
    const disk = folder();
    const one = side([mark('a', 'Words', WHILE_AGO)]);
    const two = side([mark('a', 'Words', WHILE_AGO)]);
    two.forget('a', WHILE_AGO + 10);
    await syncOnce(disk.folder, two.store);
    one.held.marks = [mark('a', 'Words', EARLIER)];
    await syncOnce(disk.folder, one.store);
    await syncOnce(disk.folder, two.store);
    one.forget('a', JUST_NOW);
    for (let round = 0; round < 3; round += 1) {
      await syncOnce(disk.folder, one.store);
      await syncOnce(disk.folder, two.store);
    }
    expect(one.held.marks).toEqual([]);
    expect(two.held.marks).toEqual([]);
  });

  it('says that something changed when all it did was take one away', async () => {
    const disk = folder();
    const one = side([mark('a', 'Words', WHILE_AGO)]);
    const two = side([mark('a', 'Words', WHILE_AGO)]);
    one.forget('a', EARLIER);
    await syncOnce(disk.folder, one.store);
    expect(changedHere(await syncOnce(disk.folder, two.store))).toBe(true);
  });
});

describe('a file that cannot be read', () => {
  it.each(['', '   ', '{"app":"kona","marks":[{"id"'])('is left alone: %j', async (text) => {
    // A drive that is still downloading hands over an empty file, or half of
    // one. Neither is a folder with nothing in it yet.
    const disk = folder(text);
    const one = side([mark('a', 'Words')]);
    await expect(syncOnce(disk.folder, one.store)).rejects.toThrow();
    expect(disk.writes).toBe(0);
    expect(disk.contents).toBe(text);
  });
});

describe('what the file holds, said out loud', () => {
  it('counts what was left in the folder', async () => {
    const disk = folder();
    const one = side([mark('a', 'Words'), mark('b', 'More')], [
      { ...createSpace('Upgrade'), markIds: ['a'] },
    ]);
    const first = await syncOnce(disk.folder, one.store);
    expect(first.holds).toEqual({ marks: 2, spaces: 1 });
    const again = await syncOnce(disk.folder, one.store);
    expect(again.wrote).toBe(false);
    expect(again.holds).toEqual({ marks: 2, spaces: 1 });
  });
});

describe('a folder that carries only some spaces', () => {
  const work = { ...createSpace('Work'), id: 'w', origin: 'w', markIds: ['w1'] };
  const home = { ...createSpace('Home'), id: 'h', origin: 'h', markIds: ['h1'] };
  const library = () =>
    side([mark('w1', 'Work words'), mark('h1', 'Home words'), mark('x1', 'In no space')], [work, home]);

  it('settles beside a machine that puts everything in', async () => {
    const disk = folder();
    const all = side([mark('y1', 'Theirs, in no space')]);
    const some = library();
    const scope: Scope = { kind: 'spaces', origins: ['w'] };
    for (let round = 0; round < 3; round += 1) {
      await syncOnce(disk.folder, all.store);
      await syncOnce(disk.folder, some.store, scope);
    }
    const settled = disk.writes;
    await syncOnce(disk.folder, all.store);
    await syncOnce(disk.folder, some.store, scope);
    expect(disk.writes).toBe(settled);
    expect(disk.contents).toContain('Theirs, in no space');
    expect(disk.contents).not.toContain('Home words');
  });

  it('says nothing about what was deleted outside them', async () => {
    const disk = folder();
    const some = library();
    some.forget('h1', JUST_NOW);
    await syncOnce(disk.folder, some.store, { kind: 'spaces', origins: ['w'] });
    expect(disk.contents).not.toContain('h1');
  });

  it('still passes on a deletion of something the folder holds', async () => {
    const disk = folder();
    const scope: Scope = { kind: 'spaces', origins: ['w'] };
    const some = library();
    const other = side();
    await syncOnce(disk.folder, some.store, scope);
    await syncOnce(disk.folder, other.store, scope);
    expect(other.held.marks.map((each) => each.id)).toEqual(['w1']);
    some.forget('w1', JUST_NOW);
    await syncOnce(disk.folder, some.store, scope);
    await syncOnce(disk.folder, other.store, scope);
    expect(other.held.marks).toEqual([]);
  });

  it('takes out what is no longer ticked, and leaves what somebody else put in', async () => {
    const disk = folder();
    const other = side([mark('t1', 'Their words')], [
      { ...createSpace('Theirs'), id: 't', origin: 't', markIds: ['t1'] },
    ]);
    await syncOnce(disk.folder, other.store, { kind: 'spaces', origins: ['t'] });
    const mine = library();
    await syncOnce(disk.folder, mine.store);
    expect(disk.contents).toContain('In no space');

    // Everything, and then only the work: the rest of it has to come out of
    // the file, or the screen would be describing a file that is not there.
    const narrowed: Scope = { kind: 'spaces', origins: ['w'], leaving: ['h'] };
    await syncOnce(disk.folder, mine.store, narrowed);
    expect(disk.contents).toContain('Work words');
    expect(disk.contents).not.toContain('Home words');
    expect(disk.contents).not.toContain('In no space');
    expect(disk.contents).toContain('Their words');
    // Out of the folder and not out of the library.
    expect(mine.held.marks.map((each) => each.id).sort()).toEqual(['h1', 't1', 'w1', 'x1']);
  });
});
