import { describe, expect, it } from 'vitest';
import { createBackup, readBackup } from '../src/core/backup';
import { makePerson } from '../src/core/people';
import { addComment, addFinding, addMark, createSpace, recordDecision } from '../src/core/spaces';
import { paged, type Mark } from '../src/core/types';

const mark = (id: string) => ({ id, site: 'chatgpt', pageId: 'c1', snapshot: 'some text' }) as Mark;

describe('backup', () => {
  it('survives a round trip', () => {
    // Read back carrying both names for a page, which is what `paged` leaves
    // on anything coming through a door: the new one for this copy of Kona,
    // the old one for whatever is reading the same file on the other side of
    // a store review.
    const marks = [mark('a'), mark('b')];
    expect(readBackup(createBackup(marks)).marks).toEqual(marks.map(paged));
  });

  it('reads a backup written before a page was called a page', () => {
    // The case that would not have failed loudly. `isMark` insisting on the
    // new name would drop every highlight in an old file and report an empty
    // library rather than an unreadable one.
    const old = JSON.stringify({
      app: 'kona',
      version: 2,
      exportedAt: 1,
      marks: [
        {
          id: 'a',
          site: 'chatgpt',
          conversationId: 'c1',
          conversationTitle: 'Upgrading Postgres',
          snapshot: 'some text',
        },
      ],
    });
    const [restored] = readBackup(old).marks;
    expect(restored?.pageId).toBe('c1');
    expect(restored?.pageTitle).toBe('Upgrading Postgres');
  });

  it('also accepts a plain list of highlights', () => {
    expect(readBackup(JSON.stringify([mark('a')])).marks.length).toBe(1);
  });

  it('skips entries that are not highlights', () => {
    const file = JSON.stringify({ marks: [mark('a'), { id: 'b' }, null, 'nope'] });
    expect(readBackup(file).marks.map((m) => m.id)).toEqual(['a']);
  });

  it('explains what is wrong with a bad file', () => {
    expect(() => readBackup('not json')).toThrow(/readable/);
    expect(() => readBackup('{"hello":"world"}')).toThrow(/backup/);
    expect(() => readBackup('[]')).toThrow(/No highlights/);
  });

  it('reads a backup from before spaces existed', () => {
    const old = JSON.stringify({ app: 'kona', version: 1, exportedAt: 1, marks: [mark('a')] });
    const restored = readBackup(old);
    expect(restored.marks).toHaveLength(1);
    expect(restored.spaces).toEqual([]);
  });
});

describe('a backup that has to move everything', () => {
  const priya = makePerson('Priya', 'p1');
  const marks = [mark('a'), mark('b')];

  function worked() {
    let space = addMark(createSpace('Upgrade', 'Can we do it without downtime?'), 'a', priya);
    space = addMark(space, 'b', priya);
    space = addComment(space, 'a', 'This is the one that bit us.', priya, 100);
    space = addFinding(space, 'Link mode is faster', 'supports', ['a'], priya, 110);
    space = recordDecision(space, 'Go in January.', priya, 120);
    return space;
  }

  it('brings the question, the evidence and what was concluded', () => {
    const restored = readBackup(createBackup(marks, [worked()]));
    const space = restored.spaces[0]!;
    expect(space.name).toBe('Upgrade');
    expect(space.question).toBe('Can we do it without downtime?');
    expect(space.markIds).toEqual(['a', 'b']);
    expect(space.findings[0]?.claim).toBe('Link mode is faster');
    expect(space.decision?.body).toBe('Go in January.');
  });

  it('brings the discussion and who everybody was', () => {
    const restored = readBackup(createBackup(marks, [worked()]));
    const space = restored.spaces[0]!;
    expect(space.comments?.[0]?.body).toBe('This is the one that bit us.');
    expect(space.people?.map((person) => person.name)).toEqual(['Priya']);
    expect(space.gathered?.a).toBe('p1');
  });

  it('drops a space citing highlights the file does not have', () => {
    // The same rule a shared space follows: a claim may only cite evidence
    // that came with it.
    const restored = readBackup(createBackup([mark('a')], [worked()]));
    expect(restored.spaces[0]?.markIds).toEqual(['a']);
    expect(restored.spaces[0]?.comments).toHaveLength(1);
  });

  it('takes nothing from a spaces field that is not spaces', () => {
    const file = JSON.stringify({ marks: [mark('a')], spaces: ['nope', null, 42, {}] });
    expect(readBackup(file).spaces).toEqual([]);
  });

  // Kona used to keep a name and a signing key for you, written into the
  // backup so a second machine could carry on as you. All of it went: there
  // was nothing to sign in to and the row that held it looked exactly like
  // somewhere you would. A file written by a copy of Kona that still had one
  // has to keep reading, or the removal would strand every backup taken
  // before it, which is why the version did not change.
  it('reads a file from when there was an identity, and drops it', () => {
    const file = JSON.stringify({
      app: 'kona',
      version: 2,
      exportedAt: 1,
      marks: [mark('a'), mark('b')],
      identity: { me: { id: 'p1', name: 'Priya' }, signingKey: { kty: 'EC' } },
    });
    const restored = readBackup(file);
    expect(restored.marks).toHaveLength(2);
    expect('identity' in restored).toBe(false);
  });
});
