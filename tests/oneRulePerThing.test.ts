import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * One rule per thing, in the library's stylesheet.
 *
 * This exists because of what a design pass found. `.lib-row` was declared
 * twice, a few hundred lines apart: the first gave the row its padding and the
 * hairline under it, the second made it a flex container. Nobody wrote the
 * second one meaning to change the first, but it did, and the line saying
 * where a highlight came from spent months in a 150px gutter beside the words,
 * wrapping to anywhere between two and four ragged lines, while its own
 * `padding-left` sat there describing a layout it no longer had.
 *
 * That is not a bug anybody can see in a diff. The second rule looks correct
 * on its own and the first looks correct on its own. It is only visible on
 * screen, or from here.
 *
 * A repeated selector is sometimes deliberate, and the allowed list below is
 * where saying so goes. Everything else is the same accident waiting again.
 */
const CSS = resolve(process.cwd(), 'app/src/library.css');

/**
 * Selectors that are repeated on purpose.
 *
 * `.lib-row-do` is the case: it is grouped with its cousins for the shape they
 * share, then given its own quiet colouring, and the comment above that second
 * rule argues for it. Grouped selectors are read as a group here, so this
 * names the single-selector rule that follows one.
 */
const ON_PURPOSE = new Set(['.lib-row-do']);

/**
 * Every selector that heads a rule, said together with the block it is in.
 *
 * The context matters and nearly cost this test its point: `.lib-top` is
 * declared at the top level and again inside the phone's media query, which is
 * how responsive CSS is written and not a mistake at all. What is a mistake is
 * the same selector twice in the *same* block, where the second quietly edits
 * the first. So a selector is identified by where it is as well as what it is.
 */
function selectorsIn(css: string): string[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: string[] = [];
  const context: string[] = [];
  let head = '';
  for (const character of withoutComments) {
    if (character === '{') {
      const selector = head.trim().replace(/\s+/g, ' ');
      head = '';
      if (selector.startsWith('@')) {
        context.push(selector);
      } else {
        // A declaration block, so nothing nested inside it is a rule head.
        context.push('');
        if (selector) found.push([...context.slice(0, -1), selector].join(' | '));
      }
    } else if (character === '}') {
      context.pop();
      head = '';
    } else {
      head += character;
    }
  }
  return found;
}

describe("the library's stylesheet", () => {
  it('decides each selector in exactly one place', () => {
    const seen = new Set<string>();
    const twice: string[] = [];
    for (const selector of selectorsIn(readFileSync(CSS, 'utf8'))) {
      if (seen.has(selector) && !ON_PURPOSE.has(selector)) twice.push(selector);
      seen.add(selector);
    }
    expect(twice).toEqual([]);
  });

  it('reads a grouped selector as its own thing, not as each of its parts', () => {
    // Otherwise the check would fire on every sensible `a, b {}` followed by
    // `a {}`, which is ordinary cascade and not the accident above.
    const selectors = selectorsIn('.a, .b { color: red; }\n.a { color: blue; }');
    expect(selectors).toEqual(['.a, .b', '.a']);
  });

  it('does not count a selector written inside a comment', () => {
    // This file's comments quote selectors to explain them, including the one
    // that caused all this.
    expect(selectorsIn('/* .lib-row { was here twice } */\n.lib-row { padding: 0; }')).toEqual([
      '.lib-row',
    ]);
  });
});
