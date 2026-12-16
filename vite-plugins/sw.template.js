// déjà q's service worker: after one visit, home and the open subjects work without a
// connection (SPEC §10, proven by e2e/offline.spec.ts). It also covers the ~40 s the
// server needs to wake up: when it doesn't answer quickly, the kept copy is shown.
// Built into dist/sw.js by service-worker.ts, which fills in the two constants.

const CACHE = "dejaq-" + "__VERSION__";
const FILES = ["__FILES__"];
const SHELL = "/";
const LIST = "/api/subjects";
const SUBJECT = /^\/api\/subjects(\/[a-z0-9]{2,8})?$/;
const PATIENCE_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // "reload" skips the browser's HTTP cache, so a new version never keeps old files.
      await cache.addAll([SHELL, ...FILES].map((url) => new Request(url, { cache: "reload" })));
      await keepSubjects(cache).catch(() => undefined); // the app still installs without them
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("dejaq-") && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

/**
 * The subject list and the open subjects. The subjects are asked for without the cookie:
 * with it, the server would take this for you opening a radar, which invites count.
 */
async function keepSubjects(cache) {
  const list = await fetch(LIST);
  if (!list.ok) return;
  await cache.put(LIST, list.clone());
  const { subjects } = await list.json();
  const open = subjects.filter((s) => s.status === "open").map((s) => `${LIST}/${s.code}`);
  await Promise.all(
    open.map(async (url) => {
      const res = await fetch(url, { credentials: "omit" });
      if (res.ok) await cache.put(url, res);
    }),
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Files and the API opened in a tab are not the app. Never swap them for it.
    if (url.pathname.startsWith("/api/") || /\.[a-z0-9]+$/i.test(url.pathname)) return;
    event.respondWith(networkFirst(event, SHELL));
  } else if (SUBJECT.test(url.pathname)) {
    event.respondWith(networkFirst(event, url.pathname));
  } else if (url.pathname.startsWith("/assets/") || FILES.includes(url.pathname)) {
    event.respondWith(cacheFirst(event));
  }
  // Everything else (your profile, practice, invites) always goes to the server.
});

/** The server's answer, or the kept copy when it is down, slow or failing. */
async function networkFirst(event, key) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request).then(async (res) => {
    // The page itself is only kept at install, together with the files it belongs to.
    if (res.ok && key !== SHELL) await cache.put(key, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => undefined));
  const kept = await cache.match(key);
  if (!kept) return network;
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
  const res = await Promise.race([network.catch(() => undefined), late]);
  return res && res.status < 500 ? res : kept;
}

/** Built files never change under the same name (a new build is a new cache). */
async function cacheFirst(event) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(event.request, { ignoreVary: true });
  if (kept) return kept;
  const res = await fetch(event.request);
  if (res.ok) event.waitUntil(cache.put(event.request, res.clone()));
  return res;
}
