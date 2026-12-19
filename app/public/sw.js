// Kona holds everything in IndexedDB, so the only job here is to make the app
// installable and to keep its own shell working without a connection. Nothing
// a user saves is ever cached or sent anywhere.
//
// That has to include what is shared into Kona on Android. A share arrives as
// the words themselves, in the address: ./?title=&text=&url=. Asking the
// network for that address hands the words to whoever hosts the page, and
// caching under it keeps a second copy of them, so neither happens here. The
// page is asked for without them, and reads them out of its own location.

// v3 rather than v2: the old worker kept every share it saw under the address
// it came in on, and the name moving is what throws those away.
const CACHE = 'kona-shell-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(['./', './index.html', './manifest.webmanifest'])),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(request.mode === 'navigate' ? page(request, url) : part(request));
});

/**
 * A navigation. Network first, so a reinstalled app picks up a new build, and
 * the cached shell when there is no connection.
 */
async function page(request, url) {
  const bare = url.origin + url.pathname;
  try {
    // A redirect is handed back for the browser to follow. One followed here
    // would be refused, because this is the answer to a navigation.
    const response = await fetch(bare, {
      cache: request.cache,
      credentials: 'same-origin',
      redirect: 'manual',
      referrerPolicy: 'no-referrer',
    });
    keep(bare, response);
    return response;
  } catch {
    return (await caches.match(bare)) ?? (await caches.match('./index.html')) ?? Response.error();
  }
}

/**
 * Everything the page is made of.
 *
 * The shell is only a fallback for a *navigation*. Handing index.html back
 * for anything else is worse than failing: a module request that receives
 * HTML fails strict MIME checking, so the app does not boot and the console
 * says the server sent the wrong type, which sends you looking at the
 * server. That is what v1 did to every hashed script it had not cached yet,
 * which is any of them after a new build.
 */
async function part(request) {
  try {
    // No referrer: it would be the address of the page asking, share and all.
    const response = await fetch(new Request(request, { referrerPolicy: 'no-referrer' }));
    keep(request, response);
    return response;
  } catch {
    // Or let it fail as what it is: a request that could not be made.
    return (await caches.match(request)) ?? Response.error();
  }
}

/** Only a whole, good answer, or one bad minute on the host is kept for later. */
function keep(address, response) {
  if (response.status !== 200 || response.redirected) return;
  const copy = response.clone();
  void caches.open(CACHE).then((cache) => cache.put(address, copy));
}
