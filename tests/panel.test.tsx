import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Panel } from '../src/ui/Panel';
import type {
  ActiveSpaceState,
  KonaController,
  PanelItem,
  ViewState,
} from '../src/content/controller';
import { DEFAULT_PENS } from '../src/core/pens';

let host: HTMLElement | undefined;

afterEach(() => {
  if (host) render(null, host);
  host?.remove();
  host = undefined;
});

const base: ViewState = {
  enabled: true,
  pageId: 'c1',
  items: [],
  undo: null,
  selection: null,
  card: null,
  health: 'ok',
  settled: true,
  noun: 'page',
  pens: DEFAULT_PENS,
  outlines: [],
} as unknown as ViewState;

const item = (id: string, rest: Partial<PanelItem> = {}): PanelItem =>
  ({
    mark: { id, snapshot: `The words of ${id}`, color: 'yellow', label: '' },
    found: true,
    ...rest,
  }) as PanelItem;

const space: ActiveSpaceState = {
  id: 'sp1',
  name: 'Attention',
  items: [],
} as unknown as ActiveSpaceState;

const controller = () =>
  ({
    subscribe: vi.fn(() => () => undefined),
    getState: vi.fn(() => base),
    jump: vi.fn(),
    preview: vi.fn(),
    dismiss: vi.fn(),
  }) as unknown as KonaController;

/**
 * A generous wait, on purpose.
 *
 * These assert on a Preact effect: render, then the effect attaches a
 * listener, then a key press re-renders. Under a loaded suite that chain took
 * longer than vi.waitFor's one-second default, so the test passed alone and
 * failed with the other forty-five files running. A flake is worse than a
 * failure, because it fails in CI on somebody else's afternoon.
 */
const PATIENT = { timeout: 5000 };

function open(state: ViewState, kona = controller()) {
  host = document.createElement('div');
  document.body.append(host);
  render(<Panel state={state} controller={kona} />, host);
  host.querySelector<HTMLElement>('.kona-rest')?.click();
  return host;
}

/**
 * 2f describes a pair: *This page* and the space, appearing together only
 * when a space is active. A single tab is not a pair. It was drawn anyway,
 * which put a switch with nowhere to go above a list it was already
 * describing, and made it the second thing you saw on a page with nothing
 * kept on it.
 */
describe('the panel tabs', () => {
  it('are not drawn at all when there is no space to switch to', async () => {
    const where = open(base);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);
    expect(where.querySelector('.kona-panel-tabs')).toBeNull();
  });

  it('appear as a pair once a space is active', async () => {
    const where = open({ ...base, activeSpace: space } as ViewState);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);
    const tabs = [...where.querySelectorAll('.kona-panel-tab')].map((t) => t.textContent?.trim());
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toContain('This page');
    expect(tabs[1]).toContain('Attention');
  });

  it('still says there is nothing here, which the tab was not needed for', async () => {
    const where = open(base);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);
    expect(where.querySelector('.kona-panel-none')?.textContent).toMatch(/nothing kept/i);
  });
});

/**
 * Kona said *this page has changed* about three different things, and it was
 * true of one of them. A chat keeps only part of itself on the page, so a
 * highlight from last week is usually just further up; and a site that had
 * rebuilt its markup had not lost anything, Kona had stopped being able to
 * read it.
 */
describe('what the panel says about a highlight it cannot see', () => {
  const openWith = async (state: Partial<ViewState>, kona = controller()) => {
    const where = open({ ...base, ...state } as ViewState, kona);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).not.toBeNull(), PATIENT);
    return where;
  };

  it('says a page has changed when the words are not on it', async () => {
    const where = await openWith({ items: [item('a'), item('b', { found: false })] });
    expect(where.querySelector('.kona-lost-head')?.textContent).toBe('This page has changed');
  });

  it('says nothing of the kind while the page is still arriving', async () => {
    const where = await openWith({ settled: false, items: [item('b', { found: false })] });
    expect(where.querySelector('.kona-lost')).toBeNull();
    expect(where.textContent).toContain('The words of b');
  });

  it('in a chat, says they are elsewhere in it, and offers to go there', async () => {
    const kona = controller();
    const where = await openWith({ noun: 'chat', items: [item('b', { found: false })] }, kona);
    expect(where.querySelector('.kona-lost')).toBeNull();
    expect(where.textContent).toContain('Elsewhere in this chat');
    where.querySelector<HTMLElement>('.kona-panel-card')!.click();
    expect(kona.jump).toHaveBeenCalledWith('b', expect.anything());
  });

  it('in a chat, says it has changed once it has been looked through', async () => {
    const where = await openWith({
      noun: 'chat',
      items: [item('b', { found: false, sought: true })],
    });
    expect(where.querySelector('.kona-lost-head')?.textContent).toBe('This chat has changed');
  });

  it('says it does not recognise the page, and not that anything was lost', async () => {
    const where = await openWith({
      noun: 'chat',
      health: 'no-messages',
      items: [item('b', { found: false })],
    });
    const heads = [...where.querySelectorAll('.kona-lost-head')].map((each) => each.textContent);
    expect(heads).toEqual(['Kona does not recognise this page']);
    expect(where.querySelector('.kona-lost-report')?.getAttribute('href')).toContain('/issues/new');
  });

  it('carries as much of that on the mark itself, which most people never open', () => {
    host = document.createElement('div');
    render(
      <Panel state={{ ...base, health: 'no-messages' } as ViewState} controller={controller()} />,
      host,
    );
    const mark = host.querySelector('.kona-rest')!;
    expect(mark.classList.contains('kona-rest--blind')).toBe(true);
    expect(mark.getAttribute('aria-label')).toBe('Kona, does not recognise this page');
  });
});

/**
 * The card a highlight sits in is `width: 100%` with padding and a border on
 * top of it. Without border-box that is twenty-six pixels wider than the list
 * holding it, the list scrolls on its y axis so the browser gives it an x
 * axis too, and the panel grows a horizontal scrollbar. happy-dom lays
 * nothing out, so this reads the rule rather than the geometry.
 */
describe('what the panel is built on', () => {
  it('sets border-box for everything in the page UI, once, at the top', () => {
    const css = readFileSync(resolve('src/ui/shadow.css'), 'utf8');
    expect(css).toMatch(/\.kona-tokens \*[^{]*\{[^}]*box-sizing:\s*border-box/s);
  });

  it('opens from the mark rather than across the screen from it', () => {
    // It was anchored to the top while the mark it opens from sits at the
    // bottom, so clicking the one thing Kona shows at rest threw the panel to
    // the other end of the window. 2h never says which end; it says the
    // resting mark takes the same inset both ways, and this keeps the panel
    // on that inset too.
    const css = readFileSync(resolve('src/ui/panel.css'), 'utf8');
    // The block that gives the panel its box, not the one it shares with the
    // resting mark: both are selected as `.kona-panel {`.
    const panel = /\.kona-panel \{([^}]*width: 324px[^}]*)\}/.exec(css)?.[1] ?? '';
    expect(panel).toMatch(/bottom:\s*var\(--kona-space-24\)/);
    expect(panel).not.toMatch(/top:/);
  });

  it('is still a sheet at the foot of a phone, with no top to float to', () => {
    const css = readFileSync(resolve('src/ui/panel.css'), 'utf8');
    const phone = css.slice(css.indexOf('@media (max-width: 839px)'));
    const rule = /\.kona-panel \{([^}]*)\}/.exec(phone)?.[1] ?? '';
    expect(rule).toMatch(/bottom:\s*0/);
    expect(rule).not.toMatch(/top:/);
  });
});

describe('going to a highlight from the panel', () => {
  const openWith = async (kona = controller()) => {
    const where = open({ ...base, items: [item('m1')] } as ViewState, kona);
    await vi.waitFor(() => expect(where.querySelector('.kona-panel-card')).not.toBeNull(), PATIENT);
    return where;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('closes the sheet in a narrow window, which the words would land behind', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const kona = controller();
    const where = await openWith(kona);
    where.querySelector<HTMLElement>('.kona-panel-card')!.click();
    expect(kona.jump).toHaveBeenCalledWith('m1', { thenOpen: true });
    await vi.waitFor(() => expect(where.querySelector('.kona-panel')).toBeNull(), PATIENT);
  });

  it('leaves the panel open beside the page in a wide one', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const where = await openWith();
    where.querySelector<HTMLElement>('.kona-panel-card')!.click();
    await new Promise((done) => setTimeout(done, 50));
    expect(where.querySelector('.kona-panel')).not.toBeNull();
  });

  it('puts out the light on the words when it closes', async () => {
    const kona = controller();
    const where = await openWith(kona);
    where.querySelector<HTMLElement>('.kona-panel-close')!.click();
    expect(kona.preview).toHaveBeenLastCalledWith(null);
  });

  it('scrolls as one, so nothing is squeezed out by a long list beside it', async () => {
    const where = open(
      { ...base, noun: 'chat', items: [item('m1'), item('m2', { found: false })] } as ViewState,
    );
    await vi.waitFor(() => expect(where.querySelectorAll('.kona-panel-list')).toHaveLength(2), PATIENT);
    const body = where.querySelector('.kona-panel-body')!;
    for (const list of where.querySelectorAll('.kona-panel-list')) expect(body.contains(list)).toBe(true);
    const css = readFileSync(resolve('src/ui/panel.css'), 'utf8');
    expect(css.match(/\.kona-panel-list \{[^}]*\}/)![0]).not.toContain('overflow');
  });
});

describe('choosing a space with the keyboard', () => {
  it('stays in the picker, and afterwards on the button that opens it', async () => {
    const { storage } = await import('#imports');
    await storage.setItem('local:spaces', [
      { id: 'sp1', name: 'Attention', markIds: [], createdAt: 1, updatedAt: 1 },
    ]);
    const kona = { ...controller(), setActiveSpace: vi.fn(async () => undefined) } as unknown as KonaController;
    const where = open(base, kona);
    await vi.waitFor(() => expect(where.querySelector('.kona-going-set')).not.toBeNull(), PATIENT);
    await new Promise((done) => setTimeout(done, 50));
    const press = (what: string) => {
      const button = where.querySelector<HTMLElement>(what)!;
      button.focus();
      button.click();
    };
    press('.kona-going-set');
    await vi.waitFor(
      () => expect(document.activeElement?.className).toBe('kona-going-choice'),
      PATIENT,
    );
    press('.kona-going-choice');
    await vi.waitFor(() => expect(document.activeElement?.className).toBe('kona-going-set'), PATIENT);
    await storage.removeItem('local:spaces');
  });
});
