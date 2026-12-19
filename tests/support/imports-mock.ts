// Stand-ins for the parts of WXT's runtime the extension uses, so it can run on a plain web page.
type Listener = (value: unknown) => void;
type ChangeListener = (changes: Record<string, unknown>, area: string) => void;

const watchers = new Map<string, Set<Listener>>();
const messageListeners = new Set<(message: unknown) => unknown>();

/** Delivers a runtime message to whatever is listening, for the harness. */
export function deliverMessage(message: unknown): void {
  for (const listener of messageListeners) listener(message);
}
const changeListeners = new Set<ChangeListener>();
// Extension storage keys have no area prefix, so drop it the way WXT does.
const plainKey = (key: string) => key.replace(/^(local|session|sync|managed):/, '');

export const storage = {
  async getItem<T>(key: string): Promise<T | null> {
    const raw = localStorage.getItem(plainKey(key));
    return raw === null ? null : (JSON.parse(raw) as T);
  },
  async setItem(key: string, value: unknown): Promise<void> {
    localStorage.setItem(plainKey(key), JSON.stringify(value));
    watchers.get(key)?.forEach((listener) => listener(value));
    changeListeners.forEach((listener) => listener({ [plainKey(key)]: { newValue: value } }, 'local'));
  },
  async removeItem(key: string): Promise<void> {
    localStorage.removeItem(plainKey(key));
    watchers.get(key)?.forEach((listener) => listener(null));
    changeListeners.forEach((listener) =>
      listener({ [plainKey(key)]: { newValue: undefined } }, 'local'),
    );
  },
  watch<T>(key: string, callback: (value: T | null) => void): () => void {
    const listener = callback as Listener;
    if (!watchers.has(key)) watchers.set(key, new Set());
    watchers.get(key)!.add(listener);
    return () => watchers.get(key)?.delete(listener);
  },
};

export const browser = {
  runtime: {
    async sendMessage(message: unknown) {
      console.info('[harness] runtime.sendMessage', message);
      return null;
    },
    /**
     * Real listeners, because two things the extension does arrive only as a
     * runtime message: the right-click menu's "highlight this selection" and
     * "keep this picture" (16, 18). A no-op here meant neither could be tried
     * anywhere but in a packed extension.
     */
    onMessage: {
      addListener(listener: (message: unknown) => unknown) {
        messageListeners.add(listener);
      },
      removeListener(listener: (message: unknown) => unknown) {
        messageListeners.delete(listener);
      },
    },
    // Extension pages link to each other by extension URL; in the harness they
    // are plain pages sitting next to one another.
    getURL(path: string) {
      return path.replace(/^\//, './');
    },
  },
  // The popup asks which tab you are on, and whether it may read that site.
  // In the harness it is always the same pretend tab, already allowed.
  tabs: {
    async query(_filter: unknown) {
      return [{ id: 1, url: 'https://chatgpt.com/c/harness-chat', active: true }];
    },
  },
  permissions: {
    async contains(_what: unknown) {
      return true;
    },
    async request(_what: unknown) {
      return true;
    },
    async remove(_what: unknown) {
      return true;
    },
  },
  storage: {
    local: {
      async get(): Promise<Record<string, unknown>> {
        const everything: Record<string, unknown> = {};
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)!;
          try {
            everything[key] = JSON.parse(localStorage.getItem(key)!);
          } catch {
            // Not ours; skip anything that isn't JSON.
          }
        }
        return everything;
      },
    },
    onChanged: {
      addListener: (listener: ChangeListener) => changeListeners.add(listener),
      removeListener: (listener: ChangeListener) => changeListeners.delete(listener),
    },
  },
};

interface UiOptions<T> {
  name: string;
  /** WXT's own default is open, and so is this one's. Kona asks for closed. */
  mode?: ShadowRootMode;
  /** A selector WXT resolves to mount against. Kona uses 'html', see 2h. */
  anchor?: string;
  onMount: (container: HTMLElement) => T;
  onRemove?: (mounted: T | undefined) => void;
}

/**
 * The inside of Kona's layer, for a harness or a test.
 *
 * The real one is closed, so `document.querySelector('kona-ui').shadowRoot` is
 * null here exactly as it is for a page. This is the way round that, and it
 * exists in no build that ships.
 */
export let insideKona: ShadowRoot | null = null;

export async function createShadowRootUi<T>(_ctx: unknown, options: UiOptions<T>) {
  const host = document.createElement(options.name);
  const shadow = host.attachShadow({ mode: options.mode ?? 'open' });
  insideKona = shadow;
  const container = document.createElement('div');
  shadow.append(container);
  // Same default as WXT's isolateEvents: keyboard events don't escape the shadow root.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }

  let mounted: T | undefined;
  return {
    mount() {
      // Honour the anchor, so the harness mounts where the extension does.
      // Kona asks for 'html' because a transform on <body> would make it the
      // containing block for the panel's fixed positioning (2h), and a harness
      // that always used body could never show that going wrong.
      const anchor = options.anchor ? document.querySelector(options.anchor) : document.body;
      (anchor ?? document.body).append(host);
      mounted = options.onMount(container);
    },
    remove() {
      options.onRemove?.(mounted);
      host.remove();
    },
  };
}

export function createHarnessContext() {
  return {
    isInvalid: false,
    onInvalidated(_callback: () => void) {},
    setTimeout: (callback: () => void, ms: number) => window.setTimeout(callback, ms),
    addEventListener(
      target: EventTarget,
      type: string,
      handler: (event: any) => void,
      options?: AddEventListenerOptions,
    ) {
      if (type !== 'wxt:locationchange') {
        target.addEventListener(type, handler, options);
        return;
      }
      // WXT detects SPA navigation by polling the URL; do the same.
      let last = location.href;
      window.setInterval(() => {
        if (location.href === last) return;
        const oldUrl = new URL(last);
        last = location.href;
        handler({ newUrl: new URL(last), oldUrl });
      }, 300);
    },
  };
}
