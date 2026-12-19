/**
 * Fake conversations in each site's markup, for exercising the extension offline.
 *
 * **They cannot tell you whether Kona works on the real sites.** They are
 * written here, by hand, in the shapes the adapters look for, so they go on
 * passing on the day a site changes and every one of them stops working. That
 * happened: ChatGPT dropped all of its old attributes in November 2026 and
 * these said nothing. So each shape carries the date somebody measured it, and
 * a shape is added when a site moves, never edited to match.
 */

interface Turn {
  question: string;
  answer: string;
}

export const TURNS: Turn[] = [
  {
    question: 'How do I start my docker compose stack in the background?',
    answer: `<p>Run the stack detached from the project folder:</p>
      <pre><div><button>Copy code</button></div><code>docker compose up -d</code></pre>
      <p>The <strong>-d</strong> flag keeps it running after you close the terminal. Check it with <code>docker compose ps</code> in the project folder.</p>`,
  },
  {
    question: 'And how do I stop it without losing my database?',
    answer: `<p>Use <code>docker compose down</code> in the project folder. Named volumes are kept, so your database survives.</p>
      <p>Only <code>docker compose down -v</code> deletes volumes, so avoid the <em>-v</em> flag unless you want a clean slate.</p>`,
  },
  {
    question: 'What is the difference between a process and a thread?',
    answer: `<p>A <strong>process</strong> has its own memory space. A <strong>thread</strong> runs inside a process and shares its memory with the other threads of that process.</p>
      <ul><li>Processes are isolated, so a crash stays contained.</li><li>Threads are cheaper to create but need locks around shared data.</li></ul>
      <p>The key insight is that sharing memory is both the benefit and the danger of threads.</p>`,
  },
  {
    question: 'Explain big O notation in one paragraph.',
    answer: `<p>Big O describes how the running time or memory of an algorithm grows as the input grows, ignoring constant factors. O(n) grows linearly, O(n log n) is typical for good sorting algorithms, and O(n²) means doubling the input roughly quadruples the work.</p>`,
  },
  {
    question: 'Give me a Python one-liner to reverse a string.',
    answer: `<pre><div><button>Copy code</button></div><code>reversed_text = text[::-1]</code></pre>
      <p>Slicing with a step of -1 walks the string backwards and builds a new string.</p>`,
  },
  {
    question: 'How should I structure a college project report?',
    answer: `<ol><li>Title page and abstract</li><li>Introduction and problem statement</li><li>Literature review</li><li>Design and implementation</li><li>Results and evaluation</li><li>Conclusion and future work</li></ol>
      <p>Write the abstract last, once you know what your results actually show.</p>`,
  },
  {
    question: 'What does git rebase do compared to merge?',
    answer: `<p><code>git merge</code> joins two branches with a merge commit and keeps history exactly as it happened.</p>
      <p><code>git rebase</code> replays your commits on top of another branch, giving a straight line of history. Never rebase commits that other people have already pulled.</p>`,
  },
  {
    question: 'Summarise everything we discussed.',
    answer: `<p>We covered running docker compose in the project folder, stopping it safely, processes versus threads, big O notation, reversing strings in Python, structuring a project report, and rebase versus merge.</p>`,
  },
];

const turnsOf = (pageId: string) =>
  pageId === 'harness-b' ? [...TURNS].reverse().slice(0, 4) : TURNS;

/**
 * ChatGPT's app shell, as two other projects measured it on signed-in pages
 * between 13 November and 16 December 2026. The author is the end of the unit
 * key and nowhere else, and the label naming them sits beside the message.
 */
export function renderAppShell(thread: HTMLElement, pageId: string): void {
  thread.innerHTML = turnsOf(pageId).map((turn, i) => appShellTurn(turn, i, pageId)).join('');
}

/**
 * The other half of that rebuild, seen on 15 December 2026: a chat you opened
 * earlier stays in the page beside the one you are reading, hidden.
 */
export function renderChatPutAway(pageId: string): string {
  return `<div style="display: none !important">${turnsOf(pageId)
    .map((turn, i) => appShellTurn(turn, i, pageId))
    .join('')}</div>`;
}

function appShellTurn(turn: Turn, i: number, pageId: string): string {
  const key = `fallback-turn-${i}`;
  return `
      <div data-turn-key="${key}">
        <div data-talvt-turn-state="complete">
          <h4 data-conversation-role="user" class="sr-only">You said:</h4>
          <div data-chatgpt-search-message-ids="${pageId}-u${i}">
            <div data-content-search-unit-key="${key}:0:user">
              <div data-user-message-bubble=""><div class="whitespace-pre-wrap">${turn.question}</div></div>
            </div>
          </div>
          <div data-content-search-unit-key="${key}:1:assistant">
            <h4 data-conversation-role="assistant" class="sr-only">ChatGPT said:</h4>
            <div data-chatgpt-selection-message-id="${pageId}-a${i}">
              <div data-markdown-text-style="assistant-message">${turn.answer}</div>
            </div>
            <div class="actions"><button>Copy</button></div>
          </div>
        </div>
      </div>`;
}

/** ChatGPT's markup until November 2026: messages carry an author role and an id. */
export function renderConversation(thread: HTMLElement, pageId: string): void {
  const turns = turnsOf(pageId);
  thread.innerHTML = turns
    .map(
      (turn, i) => `
      <article data-testid="conversation-turn-${i * 2 + 1}" data-turn="user">
        <h5 class="sr-only">You said:</h5>
        <div data-message-author-role="user" data-message-id="${pageId}-u${i}">
          <div class="whitespace-pre-wrap">${turn.question}</div>
        </div>
      </article>
      <article data-testid="conversation-turn-${i * 2 + 2}" data-turn="assistant">
        <h6 class="sr-only">ChatGPT said:</h6>
        <div data-message-author-role="assistant" data-message-id="${pageId}-a${i}">
          <div class="markdown prose">${turn.answer}</div>
        </div>
        <div class="actions"><button data-testid="copy-turn-action-button">Copy</button></div>
      </article>`,
    )
    .join('');
}

/** Claude's markup: test ids, no message ids, and a streaming flag on the reply. */
export function renderClaudeConversation(thread: HTMLElement): void {
  thread.innerHTML = TURNS.map(
    (turn) => `
      <div class="message">
        <div data-testid="user-message" class="font-user-message"><p>${turn.question}</p></div>
      </div>
      <div class="message" data-testid="assistant-message" data-is-streaming="false">
        <div class="font-claude-response"><div class="grid-cols-1 grid">${turn.answer}</div></div>
        <div class="actions"><button>Copy</button></div>
      </div>`,
  ).join('');
}

/**
 * Gemini's rewrite, as another project measured it on 17 December 2026 on one
 * of its two accounts. The reply says for itself whether it is finished.
 */
export function renderGeminiSections(thread: HTMLElement): void {
  thread.innerHTML = TURNS.map(
    (turn, i) => `
      <article><div><div id="r_${i}f">
        <section data-test-id="user-query">
          <div data-testid="user-prompt-bubble"><div data-testid="user-prompt-content"><p>${turn.question}</p></div></div>
        </section>
        <section data-test-id="model-response" data-turn-status="complete">
          <div data-model-response-turn-id="r_${i}f">${turn.answer}</div>
          <div data-testid="chat-response-action-bar"><button>Copy</button></div>
        </section>
      </div></div></article>`,
  ).join('');
}

/** Gemini's older page, which most accounts still have: custom elements for each turn. */
export function renderGeminiConversation(thread: HTMLElement): void {
  thread.innerHTML = TURNS.map(
    (turn) => `
      <user-query><div class="query-text"><p>${turn.question}</p></div></user-query>
      <model-response>
        <div class="response-container">
          <message-content class="model-response-text">${turn.answer}</message-content>
        </div>
        <div class="actions"><button>Copy</button></div>
      </model-response>`,
  ).join('');
}
