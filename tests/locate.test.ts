import { beforeEach, describe, expect, it } from 'vitest';
import type { MessageRef } from '../src/adapters/types';
import { describeMessage, resolveMarks } from '../src/core/locate';
import { describeQuote } from '../src/core/quote';
import { buildTextIndex } from '../src/core/textIndex';
import type { Mark, Role } from '../src/core/types';

const contentRoot = (m: MessageRef) => m.el;

function readMessages(): MessageRef[] {
  return [...document.querySelectorAll('[data-role]')].map((el, index) => ({
    el,
    role: el.getAttribute('data-role') as Role,
    messageId: el.id,
    index,
  }));
}

function messageAt(index: number): MessageRef {
  const message = readMessages()[index];
  if (!message) throw new Error(`No message at index ${index}`);
  return message;
}

function markOn(message: MessageRef, exact?: string): Mark {
  const { text } = buildTextIndex(message.el);
  const start = exact ? text.indexOf(exact) : -1;
  return {
    id: 'mark-1',
    site: 'chatgpt',
    pageId: 'conv',
    pageTitle: 'Test',
    url: 'https://chatgpt.com/c/conv',
    message: describeMessage(message, text),
    quote: exact ? describeQuote(text, { start, end: start + exact.length }) : undefined,
    label: '',
    color: 'yellow',
    snapshot: exact ?? text,
    createdAt: 0,
    updatedAt: 0,
  };
}

function resolveOnly(mark: Mark) {
  const { resolved, missing } = resolveMarks([mark], readMessages(), contentRoot);
  return { hit: resolved[0], missing };
}

beforeEach(() => {
  document.body.innerHTML = `
    <div data-role="user" id="u1"><p>How do I start docker?</p></div>
    <div data-role="assistant" id="a1"><p>Run <code>docker compose up -d</code> in the project folder.</p></div>
    <div data-role="user" id="u2"><p>And how do I stop it?</p></div>
    <div data-role="assistant" id="a2"><p>Run <code>docker compose down</code> in the project folder.</p></div>`;
});

describe('resolveMarks', () => {
  it('resolves a highlight through its message id', () => {
    const { hit, missing } = resolveOnly(markOn(messageAt(3), 'docker compose down'));
    expect(missing).toEqual([]);
    expect(hit?.message.messageId).toBe('a2');
    expect(hit?.range.toString()).toBe('docker compose down');
  });

  it('finds the highlight when message ids change', () => {
    const mark = markOn(messageAt(3), 'docker compose down');
    document.querySelectorAll('[data-role]').forEach((el, i) => (el.id = `new-${i}`));
    const { hit } = resolveOnly(mark);
    expect(hit?.message.messageId).toBe('new-3');
    expect(hit?.range.toString()).toBe('docker compose down');
  });

  it('reports a highlight as missing when its text is gone', () => {
    const mark = markOn(messageAt(3), 'docker compose down');
    document.getElementById('a2')!.innerHTML = '<p>Something else entirely.</p>';
    const { hit, missing } = resolveOnly(mark);
    expect(hit).toBeUndefined();
    expect(missing).toEqual([mark]);
  });

  it('finds a whole-message mark by fingerprint when its id changes', () => {
    const mark = markOn(messageAt(1));
    document.getElementById('a1')!.id = 'regenerated';
    expect(resolveOnly(mark).hit?.message.messageId).toBe('regenerated');
  });

  it('places a highlight whose wording was edited under it', () => {
    // The approximate pass is what makes this one work, and it is only
    // reached because every message failed the exact passes first.
    const mark = markOn(messageAt(3), 'docker compose down in the project folder');
    document.getElementById('a2')!.innerHTML =
      '<p>Run <code>docker compose stop</code> in the project folder.</p>';
    const { hit, missing } = resolveOnly(mark);
    expect(missing).toEqual([]);
    expect(hit?.message.messageId).toBe('a2');
    expect(hit?.range.toString()).toContain('docker compose stop');
  });

  it('still prefers an exact match on a later message to a near one here', () => {
    // Both messages end the same way, and the one the mark was made on now
    // holds a near miss. The passage itself is still further down, untouched
    // and in the same sentence, and that is where the highlight belongs.
    const mark = markOn(messageAt(3), 'docker compose down');
    document.getElementById('a2')!.innerHTML = '<p>Run <code>docker compose stop</code>.</p>';
    document.getElementById('a1')!.innerHTML =
      '<p>Run <code>docker compose down</code> in the project folder.</p>';
    expect(resolveOnly(mark).hit?.message.messageId).toBe('a1');
  });

  it('does not take the same command in another sentence for it', () => {
    const mark = markOn(messageAt(3), 'docker compose down');
    document.getElementById('a2')!.innerHTML = '<p>Something else entirely.</p>';
    document.getElementById('a1')!.innerHTML =
      '<p>Never type <code>docker compose down</code> while a backup is being made.</p>';
    const { hit, missing } = resolveOnly(mark);
    expect(hit).toBeUndefined();
    expect(missing).toEqual([mark]);
  });
});

/** A chat where every reply says the same command, as chats do. */
describe('a passage that is said in more than one reply', () => {
  const REPLIES = [
    'First make sure nothing is running, then npm install, and wait for it to finish.',
    'The lock file is stale. Delete it and run npm install again from the top.',
    'On the server it is different: npm install needs the production flag there.',
    'To sum up: stop the server, npm install, change the settings, start it again.',
  ];
  const chat = (replies: string[], from = 0, ids = true) => {
    document.body.innerHTML = replies
      .map((said, i) => `<div data-role="assistant" ${ids ? `id="r${i + from}"` : ''}><p>${said}</p></div>`)
      .join('');
  };
  const without = (mark: Mark): Mark => ({
    ...mark,
    message: { ...mark.message!, messageId: undefined },
  });

  it('is found in its own message, however many others say it', () => {
    chat(REPLIES);
    REPLIES.forEach((said, i) => {
      const { hit } = resolveOnly(markOn(messageAt(i), 'npm install'));
      expect(hit?.message.el.textContent).toBe(said);
    });
  });

  it('is not found in somebody else’s while its own has not loaded yet', () => {
    chat(REPLIES);
    const marks = REPLIES.slice(0, 2).map((_, i) => markOn(messageAt(i), 'npm install'));
    chat(REPLIES.slice(2), 2);
    for (const mark of marks) expect(resolveOnly(mark).missing).toEqual([mark]);
  });

  it('is found by its surroundings where the site gives no ids', () => {
    chat(REPLIES, 0, false);
    const marks = REPLIES.map((_, i) => without(markOn(messageAt(i), 'npm install')));
    // The site shows an older turn above, so every position is one out.
    chat(['Hello, ask me anything.', ...REPLIES], 0, false);
    marks.forEach((mark, i) => {
      expect(resolveOnly(mark).hit?.message.el.textContent).toBe(REPLIES[i]);
    });
  });

  it('prefers the message that has not changed a letter', () => {
    // Two drafts of one answer, the same up to well past the passage.
    const draft = 'Run npm install in the folder you cloned and then open the page. ';
    chat([`${draft}It is at port 3000.`, `${draft}It is at port 8080.`], 0, false);
    const mark = without(markOn(messageAt(1), 'npm install'));
    document.body.prepend(document.body.lastElementChild!);
    expect(resolveOnly(mark).hit?.message.el.textContent).toContain('8080');
  });

  it('is never taken for a whole message by being a word of one', () => {
    chat(['yes', 'Two parts of the answer are yes and the third is no.']);
    const mark = markOn(messageAt(0), 'yes');
    chat(['Two parts of the answer are yes and the third is no.'], 1);
    expect(resolveOnly(mark).missing).toEqual([mark]);
  });

  it('is found under another author, who is a preference and not a rule', () => {
    chat(REPLIES, 0, false);
    const mark = without(markOn(messageAt(1), 'npm install'));
    mark.message!.role = 'user';
    expect(resolveOnly(mark).hit?.message.el.textContent).toBe(REPLIES[1]);
  });

  it('is never looked for approximately outside its own message', () => {
    chat(['We ran the migration twice in production to be safe.', 'Nothing to see.']);
    const mark = markOn(messageAt(0), 'ran the migration twice in production');
    chat(['We ran the migrations twice in production to be safe.'], 5);
    expect(resolveOnly(mark).missing).toEqual([mark]);
  });

  it('is found from outside a message when it was kept as a piece of the page', () => {
    // A chat read as an ordinary page keeps surroundings from across messages.
    const text = 'You said:How do I start docker?It said:Run docker compose up -d there.';
    const exact = 'How do I start docker?';
    const start = text.indexOf(exact);
    chat(['Hello.', 'How do I start docker?', 'Run docker compose up -d there.'], 0, false);
    const mark: Mark = {
      ...markOn(messageAt(0)),
      message: { role: 'assistant', index: 0, fingerprint: 'of the whole page' },
      quote: describeQuote(text, { start, end: start + exact.length }),
    };
    expect(resolveOnly(mark).hit?.message.el.textContent).toBe(exact);
  });
});

describe('what a look at the page costs', () => {
  const changed = () => {
    document.getElementById('a2')!.innerHTML =
      '<p>Run <code>docker compose stop</code> in the project folder.</p>';
  };
  const passage = 'docker compose down in the project folder';

  it('says not yet rather than missing when it was told not to look further', () => {
    const mark = markOn(messageAt(3), passage);
    changed();
    const asked: string[] = [];
    const { resolved, missing, skipped } = resolveMarks([mark], readMessages(), contentRoot, {
      approximate: ({ id }) => (asked.push(id), false),
    });
    expect(asked).toEqual(['mark-1']);
    expect(resolved).toEqual([]);
    expect(missing).toEqual([]);
    expect(skipped).toEqual([mark]);
  });

  it('does not ask about a highlight it found, or one there is no more to do for', () => {
    const here = markOn(messageAt(1), 'docker compose up -d');
    const short = { ...markOn(messageAt(3), 'down'), id: 'short' };
    const elsewhere = { ...markOn(messageAt(3), passage), id: 'elsewhere' };
    elsewhere.message = { ...elsewhere.message!, messageId: 'not loaded' };
    document.getElementById('a2')!.textContent = 'Something else entirely.';
    const asked: string[] = [];
    const { resolved, missing, skipped } = resolveMarks(
      [here, short, elsewhere],
      readMessages(),
      contentRoot,
      { approximate: ({ id }) => !!asked.push(id) },
    );
    expect(asked).toEqual([]);
    expect(resolved.map((each) => each.mark.id)).toEqual(['mark-1']);
    expect(missing.map((each) => each.id)).toEqual(['short', 'elsewhere']);
    expect(skipped).toEqual([]);
  });

  it('remembers what a passage says now, and finds that without looking again', () => {
    const mark = markOn(messageAt(3), passage);
    changed();
    const remembered = new Map<string, string>();
    const first = resolveMarks([mark], readMessages(), contentRoot, { remembered });
    const says = first.resolved[0]!.range.toString();
    expect(says).toContain('docker compose stop');
    expect(remembered.get('mark-1')).toBe(says);
    expect([...first.cost.approximate.keys()]).toEqual(['mark-1']);

    const again = resolveMarks([mark], readMessages(), contentRoot, {
      remembered,
      approximate: () => false,
    });
    expect(again.resolved[0]!.range.toString()).toBe(says);
    expect(again.skipped).toEqual([]);
    expect(again.cost.approximate.size).toBe(0);
    expect(again.cost.total).toBeGreaterThanOrEqual(0);
  });

  it('goes back to the words that were kept when the page does', () => {
    const mark = markOn(messageAt(3), passage);
    const before = document.getElementById('a2')!.innerHTML;
    changed();
    const remembered = new Map<string, string>();
    resolveMarks([mark], readMessages(), contentRoot, { remembered });
    document.getElementById('a2')!.innerHTML = before;
    const { resolved } = resolveMarks([mark], readMessages(), contentRoot, { remembered });
    expect(resolved[0]!.range.toString()).toBe(passage);
  });

  it('keeps the order the highlights came in', () => {
    const near = { ...markOn(messageAt(3), passage), id: 'near' };
    const exact = { ...markOn(messageAt(1), 'docker compose up -d'), id: 'exact' };
    changed();
    const { resolved } = resolveMarks([near, exact], readMessages(), contentRoot);
    expect(resolved.map((each) => each.mark.id)).toEqual(['near', 'exact']);
  });
});

describe('a passage the page says twice, whose own copy was edited', () => {
  const page = (edited: boolean) => {
    document.body.innerHTML = `<div data-role="assistant" id="page">
      <p>Before anything is ready to go, run the tests with care and watch them.</p>
      <p>Later on. When the branch is ready to go, run the tests with ${edited ? 'great ' : ''}care and then tag the release.</p>
    </div>`;
  };
  const keptAtSecond = (): Mark => {
    page(false);
    const message = messageAt(0);
    const { text } = buildTextIndex(message.el);
    const start = text.indexOf('run the tests with care', text.indexOf('Later on'));
    return {
      ...markOn(message),
      site: 'web',
      quote: describeQuote(text, { start, end: start + 'run the tests with care'.length }),
    };
  };
  const later = (hit: { range: Range } | undefined) =>
    !!hit && hit.range.startContainer.parentElement!.textContent!.startsWith('Later on');

  it('is landed on at its own copy, which its surroundings say, not at the other word for word', () => {
    const mark = keptAtSecond();
    page(true);
    const { resolved, missing } = resolveMarks([mark], readMessages(), contentRoot);
    expect(missing).toEqual([]);
    expect(later(resolved[0])).toBe(true);
  });

  it('is placed where the words are while there is no time to look further, as before', () => {
    const mark = keptAtSecond();
    page(true);
    const { resolved, skipped } = resolveMarks([mark], readMessages(), contentRoot, {
      approximate: () => false,
    });
    expect(skipped).toEqual([]);
    expect(resolved).toHaveLength(1);
    expect(later(resolved[0])).toBe(false);
  });

  it('costs nothing more on a page that has not changed', () => {
    const mark = keptAtSecond();
    const asked: string[] = [];
    const { resolved } = resolveMarks([mark], readMessages(), contentRoot, {
      approximate: ({ id }) => !!asked.push(id),
    });
    expect(asked).toEqual([]);
    expect(later(resolved[0])).toBe(true);
  });
});
