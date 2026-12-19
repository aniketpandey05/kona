import { describe, expect, it } from 'vitest';
import { createBackup, readBackup } from '../src/core/backup';
import { makePerson } from '../src/core/people';
import {
  addComment,
  addFinding,
  addLink,
  addMark,
  addQuestion,
  createSpace,
  labelSpace,
  recordDecision,
  setNote,
  setSettled,
  type Space,
} from '../src/core/spaces';
import { paged, type Mark } from '../src/core/types';

const mark = (id: string) => ({ id, site: 'chatgpt', pageId: 'c1', snapshot: 'some text' }) as Mark;

/** A highlight with every field it can have, so that losing one is noticed. */
const everything = (id: string): Mark =>
  ({
    id,
    site: 'chatgpt',
    pageId: 'c1',
    pageTitle: 'Upgrading Postgres',
    url: 'https://chatgpt.com/c/c1',
    message: { messageId: 'x', role: 'assistant', index: 2, fingerprint: 'f' },
    quote: { exact: 'some text', prefix: 'before ', suffix: ' after', start: 7 },
    label: 'Some',
    color: '#14b8a6@45',
    landing: 'lost',
    image: { src: 'https://example.org/a.png', index: 1, width: 10, height: 20, kept: true },
    note: 'mine',
    order: 3,
    tags: ['one', 'two'],
    snapshot: 'some text',
    archivedAt: 30,
    createdAt: 10,
    updatedAt: 20,
    addedLater: 'by a later Kona',
  }) as unknown as Mark;

describe('backup', () => {
  it('survives a round trip', () => {
    // Read back carrying both names for a page, which is what `paged` leaves
    // on anything coming through a door: the new one for this copy of Kona,
    // the old one for whatever is reading the same file on the other side of
    // a store review.
    const marks = [everything('a'), everything('b')];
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

/**
 * Every field a space and a highlight have, through a file and back.
 *
 * Four of a space's were dropped on the way in while the screen said the
 * backup restored everything, and nothing noticed because nothing set them.
 */
describe('a backup with everything in it', () => {
  const priya = { ...makePerson('Priya', 'p1'), key: 'k' };
  const PICTURE = 'data:image/webp;base64,UklGRg==';

  function full(): Space {
    let space = createSpace('Upgrade', 'Can we do it without downtime?', 100);
    space = addMark(space, 'a', priya, 110);
    space = addMark(space, 'b', priya, 115);
    space = addComment(space, 'a', 'This is the one that bit us.', priya, 120);
    space = addFinding(space, 'Link mode is faster', 'supports', ['a'], priya, 130);
    space = addQuestion(space, 'And the replicas?', 135);
    space = recordDecision(space, 'Go in January.', priya, 140);
    space = setSettled(space, 'a', true, 150);
    space = setNote(space, 'Rehearse it on a copy first.', 160);
    space = labelSpace(space, 'work, q1', 170);
    space = addLink(space, 'https://example.org/replicas', 'Replicas', 180);
    return { ...space, position: 2 };
  }

  it('gives back every field of a highlight and a space', () => {
    const marks = [everything('a'), everything('b')];
    const spaces = [full()];
    const restored = readBackup(
      createBackup(marks, spaces, [], {
        pens: ['yellow', '#14b8a6@45'],
        pictures: { a: PICTURE },
      }),
    );
    expect(restored.marks).toEqual(marks.map(paged));
    expect(restored.spaces).toEqual(spaces);
    expect(restored.pens).toEqual(['yellow', '#14b8a6@45']);
    expect(restored.pictures).toEqual({ a: PICTURE });
  });

  it('is still version 2, so an older Kona can read it', () => {
    const file = JSON.parse(createBackup([mark('a')], [], [], { pictures: { a: PICTURE } }));
    expect(file.version).toBe(2);
  });

  it('keeps a note that was emptied, which is not the same as never written', () => {
    const { spaces } = readBackup(createBackup([mark('a')], [setNote(full(), '', 200)]));
    expect(spaces[0]?.note).toBe('');
  });

  it('gives no link to a page to read that is not a web address', () => {
    const space = { ...full(), links: [{ url: 'javascript:alert(1)', addedAt: 1 }, 'nope', null] };
    const { spaces } = readBackup(createBackup([mark('a')], [space as unknown as Space]));
    expect(spaces[0]?.links).toEqual([]);
  });

  it.each([
    ['an address', 'https://example.org/a.png'],
    ['a drawing that can hold a script', 'data:image/svg+xml;base64,PHN2Zz4='],
    ['a page', 'data:text/html;base64,PGI+'],
    ['something that is not its bytes', 'data:image/png;base64,"><script>'],
    ['nothing', 'data:image/png;base64,'],
    ['a number', 7],
    ['one far too large', `data:image/png;base64,${'A'.repeat(8_000_001)}`],
  ])('takes %s for no picture at all', (_what, data) => {
    const file = JSON.stringify({ marks: [mark('a')], pictures: { a: data } });
    expect(readBackup(file).pictures).toEqual({});
  });

  it('takes a picture only for a highlight in the same file', () => {
    const file = JSON.stringify({ marks: [mark('a')], pictures: { b: PICTURE } });
    expect(readBackup(file).pictures).toEqual({});
  });

  it('takes nothing from pens or pictures that are neither', () => {
    const file = JSON.stringify({ marks: [mark('a')], pens: ['url(x)', 3, 'blue'], pictures: 'x' });
    expect(readBackup(file)).toMatchObject({ pens: ['blue'], pictures: {} });
  });
});
