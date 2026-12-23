// Keeps the site working without a connection. Pages come from the network first, so updates show at once.
const PAGES = "pages-1", FILES = "files-1";
const CORE = ["/", "/scan", "/build", "/catalog", "/saved", "/about", "/offline"];
/** Files whose address changes when their content does, or that rarely change. */
const isFile = (path) => /^\/(_next\/static|models|ort|art|icons|photos|pinouts)\//.test(path);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((cache) => Promise.all(CORE.map((path) => cache.add(path).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== PAGES && name !== FILES) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(isFile(url.pathname) ? fileFirst(request) : networkFirst(request, url));
});

async function fileFirst(request) {
  const cache = await caches.open(FILES), kept = await cache.match(request);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.status === 200) {
    await cache.put(request, response.clone());
    void removeOld(cache, new URL(request.url));
  }
  return response;
}

/** Drop older versions of the large scanner files. */
async function removeOld(cache, { pathname, search }) {
  if (!/^\/(models|ort)\//.test(pathname)) return;
  const name = pathname.split("/").pop(), current = pathname + search;
  for (const other of await cache.keys()) {
    const url = new URL(other.url);
    if (/^\/(models|ort)\//.test(url.pathname) && url.pathname.split("/").pop() === name && url.pathname + url.search !== current) await cache.delete(other);
  }
}

async function networkFirst(request, url) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    if (response.status === 200) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const kept = await cache.match(request) ?? (request.mode === "navigate" ? await cache.match(url.pathname, { ignoreVary: true }) ?? await cache.match("/offline", { ignoreVary: true }) : undefined);
    if (kept) return kept;
    throw error;
  }
}

// On a second visit, the page asks for every part and project to be kept too.
self.addEventListener("message", (event) => {
  if (event.data !== "keep everything") return;
  event.waitUntil((async () => {
    const pages = await caches.open(PAGES), files = await caches.open(FILES);
    const list = await (await fetch("/pages.json")).json();
    for (const path of list.pages) if (!(await pages.match(path, { ignoreVary: true }))) await pages.add(path).catch(() => {});
    for (const path of list.files) if (!(await files.match(path))) await files.add(path).catch(() => {});
  })());
});
