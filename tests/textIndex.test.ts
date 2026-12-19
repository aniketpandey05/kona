import { beforeEach, describe, expect, it } from 'vitest';
import { geminiAdapter } from '../src/adapters/gemini';
import { buildTextIndex, rangeFromSpan, spanFromRange } from '../src/core/textIndex';
import { renderGeminiConversation, renderGeminiSections } from './support/chatPages';

let root: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = `
    <p id="before">outside</p>
    <div id="msg">
      <span class="sr-only">ChatGPT said:</span>
      <p>Hello <strong>bold</strong> world.</p>
      <pre><button>Copy code</button><code>npm run build</code></pre>
    </div>
    <p id="after">outside too</p>`;
  root = document.getElementById('msg')!;
});

describe('buildTextIndex', () => {
  it('keeps message text and skips page chrome', () => {
    const { text } = buildTextIndex(root);
    expect(text).toContain('Hello bold world.');
    expect(text).toContain('npm run build');
    expect(text).not.toContain('ChatGPT said');
    expect(text).not.toContain('Copy code');
  });

  it('skips a button whole, with everything inside it', () => {
    root.innerHTML = 'One <button>two <b>three <i>four</i></b></button><span aria-hidden="true"><em>five</em></span> six';
    expect(buildTextIndex(root).text).toBe('One  six');
  });

  it('stays inside the element it was given', () => {
    root.innerHTML = '<p>One</p><!-- a comment --><p></p>';
    expect(buildTextIndex(root).text).toBe('One');
    expect(buildTextIndex(root.querySelector('p:last-child')!).text).toBe('');
  });

  it('does not ask what is outside it', () => {
    // A site can hide a whole dialog while it is closed and Kona still reads it.
    const outer = document.createElement('div');
    outer.setAttribute('aria-hidden', 'true');
    root.replaceWith(outer);
    outer.append(root);
    expect(buildTextIndex(root).text).toContain('Hello bold world.');
    expect(buildTextIndex(outer).text).toBe('');
  });
});

describe('rangeFromSpan / spanFromRange', () => {
  it('round-trips a span across element boundaries', () => {
    const index = buildTextIndex(root);
    const start = index.text.indexOf('lo bold wo');
    const range = rangeFromSpan(index, { start, end: start + 10 })!;
    expect(range.toString()).toBe('lo bold wo');
    expect(spanFromRange(index, range)).toEqual({ start, end: start + 10 });
  });

  it('puts every place in the text back where it came from', () => {
    root.innerHTML = '<p>ab</p><p>c<b>de</b></p><button>no</button><p>f</p>';
    const index = buildTextIndex(root);
    expect(index.text).toBe('abcdef');
    for (let start = 0; start < 6; start++) {
      for (let end = start + 1; end <= 6; end++) {
        const range = rangeFromSpan(index, { start, end })!;
        expect(range.startContainer.nodeType).toBe(Node.TEXT_NODE);
        expect((range.startContainer as Text).data[range.startOffset]).toBe('abcdef'[start]);
        expect((range.endContainer as Text).data[range.endOffset - 1]).toBe('abcdef'[end - 1]);
      }
    }
    expect(rangeFromSpan(index, { start: 6, end: 7 })).toBeNull();
  });

  it('handles boundaries that point at elements rather than text', () => {
    const index = buildTextIndex(root);
    const strong = root.querySelector('strong')!;
    const range = document.createRange();
    range.setStartBefore(strong);
    range.setEndAfter(strong);
    const span = spanFromRange(index, range)!;
    expect(index.text.slice(span.start, span.end)).toBe('bold');
  });

  it('clips a selection that extends outside the message', () => {
    const index = buildTextIndex(root);
    const range = document.createRange();
    range.setStart(document.getElementById('before')!.firstChild!, 2);
    range.setEnd(document.getElementById('after')!.firstChild!, 3);
    expect(spanFromRange(index, range)).toEqual({ start: 0, end: index.text.length });
  });
});

/**
 * Gemini draws the question you asked in lines it hides from screen readers,
 * and says the same thing to screen readers in text it does not draw. The
 * index has to hold what is on the screen, once: what a person sees is what
 * they select, and what is not drawn cannot be selected or found.
 */
describe('buildTextIndex on Gemini', () => {
  const question = 'How do I start my docker compose stack in the background?';
  // What Gemini adds to the shapes in tests/support/chatPages.ts.
  const asGeminiDrawsIt = () => {
    for (const asked of document.querySelectorAll('.query-text, [data-testid="user-prompt-content"]')) {
      const said = asked.textContent!.trim();
      asked.innerHTML = `<span class="cdk-visually-hidden">You said </span>${said
        .split(' in ')
        .map((line) => `<p class="query-text-line" aria-hidden="true">${line}</p>`)
        .join(' in ')}`;
    }
    for (const reply of document.querySelectorAll('message-content, [data-model-response-turn-id]')) {
      reply.insertAdjacentHTML('afterbegin', '<span class="cdk-visually-hidden">Gemini said</span>');
      reply.insertAdjacentHTML('beforeend', '<mat-icon aria-hidden="true">content_copy</mat-icon>');
    }
  };

  it.each([
    ['the page most accounts still have', renderGeminiConversation],
    ['the rewrite', renderGeminiSections],
  ])('reads the question you can see, on %s, and nothing that is not drawn', (_name, draw) => {
    document.body.innerHTML = '<main id="thread"></main>';
    draw(document.getElementById('thread')!);
    asGeminiDrawsIt();
    const [asked, answer] = geminiAdapter.getMessages();
    const question_ = buildTextIndex(geminiAdapter.getContentRoot(asked!)).text;
    expect(question_.replace(/\s+/g, ' ').trim()).toBe(question);
    const reply = buildTextIndex(geminiAdapter.getContentRoot(answer!)).text;
    expect(reply).toMatch(/^Run the stack detached/);
    expect(reply).not.toContain('Gemini said');
    expect(reply).not.toContain('content_copy');
  });

  it('lets a passage of your own question be selected and kept', () => {
    document.body.innerHTML = '<main id="thread"></main>';
    renderGeminiConversation(document.getElementById('thread')!);
    asGeminiDrawsIt();
    const root = geminiAdapter.getContentRoot(geminiAdapter.getMessages()[0]!);
    const line = root.querySelector('.query-text-line')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(line, 'How do I '.length);
    range.setEnd(line, 'How do I start my docker'.length);
    const index = buildTextIndex(root);
    const span = spanFromRange(index, range)!;
    expect(index.text.slice(span.start, span.end)).toBe('start my docker');
  });
});
