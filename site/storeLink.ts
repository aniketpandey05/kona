/**
 * The Chrome card, before the listing exists and after.
 *
 * The page is plain HTML, so the one thing on it that changes by itself is
 * changed here, while it is being built: once `CHROME_STORE_URL` in
 * `src/core/plans.ts` has an address in it, the part that explains loading the
 * extension by hand is replaced by a button that installs it.
 */
const BY_HAND = /[ \t]*<!-- until listed -->[\s\S]*?<!-- \/until listed -->/;

export function withStoreLink(html: string, storeUrl: string): string {
  if (!storeUrl) return html;
  if (!BY_HAND.test(html)) throw new Error('The landing page has no "until listed" part to replace.');
  return html.replace(
    BY_HAND,
    () => `            <div class="act"><a class="primary" href="${storeUrl}">Add to Chrome</a></div>`,
  );
}
