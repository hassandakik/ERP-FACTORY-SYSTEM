// Incident recovery: invalidate cached app shells and old hashed chunks after
// confirmed production 404s on assets from previous Render releases.
// Future routine releases must not bump this marker unnecessarily.
const CACHE_VERSION = "erp-v17";
const CACHE_PREFIX = "erp-";
const OFFLINE_SHELL_CACHE = `${CACHE_VERSION}-prepared-shell`;
// Only public, versioned JS/CSS is retained here, separate from business data
// and from the ordinary asset cache, whose size cap can evict the app shell.
const MAX_PREPARED_BOOT_ASSETS = 140;
// One-time campaign marker kept outside CACHE_PREFIX so normal ERP cache cleanup
// cannot erase it and accidentally trigger this migration again later.
// iOS home-screen PWAs sometimes miss controllerchange. Keep their fallback
// one-shot, marked in a separate cache that regular ERP cleanup never deletes.
const IOS_FORCE_UPDATE_CAMPAIGN = "ios-pwa-2026-10-28-v3";
const IOS_FORCE_UPDATE_MARKER_CACHE = `hmd-force-update-${IOS_FORCE_UPDATE_CAMPAIGN}`;
const IOS_FORCE_UPDATE_MARKER_URL = "/__pwa_force_update_applied__";
// Versioned branding assets make the new icons available to existing offline installations.
const APP_SHELL = [
  "/",
  "/manifest.json?brand=dakzo-20261114-v2",
  "/dakzo-mark-dark-v2.svg",
  "/dakzo-mark-light-v2.svg",
  "/dakzo-favicon-v2.png",
  "/dakzo-icon-192-v2.png",
  "/dakzo-icon-512-v2.png",
];
// One cold visit to a large page loads about 270 hashed files; a 200-entry
// first-in-first-out cap evicted the entry chunk during it. A whole release
// has roughly 970 chunks, including translations; leave room for reuse across pages.
const MAX_STATIC_CACHE_ENTRIES = 1200;
const STATIC_CACHE_TRIM_DELAY_MS = 2000;
const HASHED_ASSET_RE =
  /^\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css|woff2?|ttf|png|jpe?g|webp|svg|ico)$/i;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" })))
    )
  );
});

self.addEventListener("activate", (event) => {
  const navigationPreload = self.registration.navigationPreload?.enable?.() ?? Promise.resolve();
  event.waitUntil(
    Promise.all([deleteErpCachesExcept(CACHE_VERSION), removeStoredPrivateArtwork(), navigationPreload.catch(() => {})])
      .then(() => self.clients.claim())
      .then(async () => {
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        clients.forEach((client) => client.postMessage({ type: "SW_UPDATED", version: CACHE_VERSION }));
        await runOneTimeIosForceUpdate(clients);
      })
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "PREPARE_OFFLINE_SHELL") {
    const port = event.ports?.[0];
    if (!port) return;
    event.waitUntil(
      prepareOfflineShell(event.data).then(() => port.postMessage({ ready: true })).catch(() => port.postMessage({ ready: false }))
    );
  }
  if (event.data?.type === "CLEAR_APP_CACHES") {
    event.waitUntil(
      deleteAllErpCaches().then(() => {
        event.ports?.[0]?.postMessage({ type: "APP_CACHES_CLEARED", version: CACHE_VERSION });
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  forgetEarlyAnswersOnWrite(request);
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // A separate catalog navigation must never replace the offline ERP shell.
  if (url.pathname.startsWith("/catalog/") || url.pathname === "/shared-stock/data") return;
  // Nor may the page where an AI assistant asks for permission.
  if (url.pathname.startsWith("/oauth/")) return;

  if (/^\/api\/retail\/media\/\d+\/?$/.test(url.pathname)) {
    // Private HTTP cache only: never serve a stored photo before server authorization.
    event.respondWith(revalidateHttpAsset(request));
  } else if (url.pathname.startsWith("/api/")) {
    event.respondWith(answerApi(event, url));
  } else if (request.mode === "navigate") {
    startEarlyReads(event, url);
    event.respondWith(navigationHandler(event));
  } else if (HASHED_ASSET_RE.test(url.pathname)) {
    event.respondWith(cacheFirstHashedAsset(request, event));
  } else if (url.pathname.startsWith("/labels/")) {
    // Private artwork uses the authorized HTTP cache. Never fall back to a
    // cached banner after logout, company change or loss of connectivity.
    const versioned = /^\/labels\/hmd-[a-z0-9-]+\.jpg$/i.test(url.pathname) && url.searchParams.get("banner") === "v3";
    event.respondWith(versioned ? revalidateHttpAsset(request) : fetch(request.clone(), { cache: "no-store" }).catch(() => new Response(null, { status: 503 })));
  } else if (url.pathname === "/release-history.json" || url.pathname === "/asset-manifest.json") {
    // The public metadata can be revalidated, but stale deployment metadata
    // may never be returned before contacting the server.
    event.respondWith(revalidateHttpAsset(request));
  } else if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/node_modules/.vite/") ||
    url.pathname.startsWith("/src/")
  ) {
    event.respondWith(networkFirstAsset(request));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});

async function deleteErpCachesExcept(keepName) {
  const keys = await caches.keys();
  await Promise.all(
    keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== keepName && key !== OFFLINE_SHELL_CACHE).map((key) => caches.delete(key))
  );
}

// Remove formerly cached authenticated artwork without evicting JS/CSS.
async function removeStoredPrivateArtwork() {
  const cache = await caches.open(CACHE_VERSION);
  const keys = await cache.keys();
  await Promise.all(keys.filter((request) => new URL(request.url).pathname.startsWith("/labels/")).map((request) => cache.delete(request)));
}

function isIosWebAppRuntime() {
  const userAgent = self.navigator?.userAgent || "";
  return /iPad|iPhone|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && /Mobile/i.test(userAgent));
}

async function runOneTimeIosForceUpdate(windowClients) {
  if (!isIosWebAppRuntime()) return;

  const markerCache = await caches.open(IOS_FORCE_UPDATE_MARKER_CACHE);
  if (await markerCache.match(IOS_FORCE_UPDATE_MARKER_URL)) return;

  // Write the marker before navigating. If iOS re-fires lifecycle events while
  // replacing the page, the same campaign can never become a refresh loop.
  await markerCache.put(
    IOS_FORCE_UPDATE_MARKER_URL,
    new Response(IOS_FORCE_UPDATE_CAMPAIGN, {
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    })
  );

  await Promise.all(
    windowClients.map(async (client) => {
      if (typeof client.navigate !== "function") return;
      try {
        const url = new URL(client.url);
        if (url.origin !== self.location.origin) return;
        url.searchParams.set("_pwa_update", IOS_FORCE_UPDATE_CAMPAIGN);
        await client.navigate(url.toString());
      } catch {
        // The next launch still gets the new worker and network-first HTML.
      }
    })
  );
}

async function deleteAllErpCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX)).map((key) => caches.delete(key)));
}

// The size check lists the whole cache, so it runs once after a burst of
// stores instead of after every file.
let staticCacheTrim = null;

function trimStaticCacheSoon() {
  if (!staticCacheTrim) {
    staticCacheTrim = new Promise((resolve) => setTimeout(resolve, STATIC_CACHE_TRIM_DELAY_MS))
      .then(async () => {
        staticCacheTrim = null;
        const cache = await caches.open(CACHE_VERSION);
        const keys = await cache.keys();
        const overflow = keys.length - MAX_STATIC_CACHE_ENTRIES;
        if (overflow > 0) await Promise.all(keys.slice(0, overflow).map((key) => cache.delete(key)));
      })
      .catch(() => {
        staticCacheTrim = null;
      });
  }
  return staticCacheTrim;
}

// Resolves once the file is stored; the size check follows on its own.
async function putBounded(cache, request, response) {
  await cache.put(request, response);
  void trimStaticCacheSoon();
}

function rejectHtmlAssetResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return null;
  return new Response("Asset response was HTML", {
    status: 503,
    headers: { "Content-Type": "text/plain" },
  });
}

async function revalidateHttpAsset(request) {
  try {
    const cache = request.cache === "reload" || request.cache === "no-store" ? request.cache : "no-cache";
    return await fetch(request.clone(), { cache });
  } catch {
    return new Response("Asset unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  }
}

function isPreparedAsset(path) {
  return typeof path === "string" && HASHED_ASSET_RE.test(path) && /\.(js|css)$/.test(path);
}

async function prepareOfflineShell({ entry, assets }) {
  if (!isPreparedAsset(entry) || !entry.endsWith(".js") || !Array.isArray(assets) ||
      assets.length > MAX_PREPARED_BOOT_ASSETS || !assets.every(isPreparedAsset)) {
    throw new Error("Invalid offline shell assets");
  }
  const shell = await fetch(new Request("/", { cache: "reload", credentials: "omit", redirect: "error" }));
  if (!shell.ok || !(shell.headers.get("content-type") || "").includes("text/html") || !(await shell.clone().text()).includes(entry)) {
    throw new Error("The online build no longer matches this tab");
  }
  const cache = await caches.open(OFFLINE_SHELL_CACHE);
  const paths = [...new Set([entry, ...assets])];
  await cache.addAll(paths.map((path) => new Request(path, { credentials: "omit", redirect: "error" })));
  await cache.put("/", shell);
  // Commit the shell only after the chunks are available. Retire superseded chunks last.
  const keep = new Set(["/", ...paths]);
  const old = await cache.keys();
  await Promise.all(old.filter((request) => !keep.has(new URL(request.url).pathname)).map((request) => cache.delete(request)));
}

async function networkOnlyApi(request) {
  try {
    return await fetch(request.clone(), { cache: "no-store" });
  } catch {
    return new Response(JSON.stringify({ error: "Offline", offline: true }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

// ── Early start-up reads ─────────────────────────────────────────────────────
// Opening a page used to wait for the HTML and the scripts before the page
// could ask who is signed in, and a Factory page waited once more for its
// access. The worker asks for those answers as soon as the page starts to open
// and hands each one to that page's own request.
//
// The answers are private, so they stay in memory (never in a cache), belong to
// the one page being opened, are used once and expire. Any write drops them:
// signing in or out and switching company are writes, so an answer from before
// such a change is never used. Every server check runs as for any other read.
const EARLY_BOOTSTRAP = "/api/bootstrap";
const EARLY_FACTORY_READS = ["/api/factory/my-access", "/api/factory/settings", "/api/my-permissions"];
const EARLY_ANSWER_MAX_AGE_MS = 30_000;
// Background reports that change neither the signed-in user nor the company.
const WRITES_KEEPING_EARLY_ANSWERS = ["/api/screen-feed/", "/api/client-metrics/", "/api/csp-report"];
const earlyPages = new Map();

function forgetEarlyAnswersOnWrite(request) {
  if (earlyPages.size === 0 || request.method === "GET" || request.method === "HEAD") return;
  const path = new URL(request.url).pathname;
  if (!WRITES_KEEPING_EARLY_ANSWERS.some((prefix) => path.startsWith(prefix))) earlyPages.clear();
}

function readEarly(path) {
  return fetch(new Request(path, { cache: "no-store", credentials: "same-origin" })).catch(() => null);
}

/** The company the session was in when the reads were made. */
async function earlyCompany(answer) {
  try {
    const response = await answer;
    if (!response?.ok) return null;
    const { companyId, company } = await response.clone().json();
    return { id: String(companyId), type: String(company?.companyType) };
  } catch {
    return null;
  }
}

function startEarlyReads(event, url) {
  const pageId = event.resultingClientId;
  if (!pageId || event.request.destination === "iframe" || /^\/login(\/|$)/.test(url.pathname)) return;
  for (const [id, page] of earlyPages) {
    if (Date.now() - page.startedAt > EARLY_ANSWER_MAX_AGE_MS) earlyPages.delete(id);
  }
  const answers = new Map();
  const start = (path) => {
    if (!answers.has(path)) answers.set(path, readEarly(path));
  };
  start(EARLY_BOOTSTRAP);
  const company = earlyCompany(answers.get(EARLY_BOOTSTRAP));
  if (/^\/factory(\/|$)/.test(url.pathname)) EARLY_FACTORY_READS.forEach(start);
  const page = { startedAt: Date.now(), answers, company };
  earlyPages.set(pageId, page);
  event.waitUntil(
    company.then((current) => {
      // Any page of a Factory company needs the same access reads.
      const stillOpening = earlyPages.get(pageId) === page;
      if (stillOpening && current?.type.startsWith("factory")) EARLY_FACTORY_READS.forEach(start);
      return Promise.all(answers.values());
    })
  );
}

/** The early answer for this page's request, or null to ask the server as usual. */
async function takeEarlyAnswer(event, url) {
  const page = earlyPages.get(event.clientId);
  if (!page || event.request.method !== "GET" || url.search || !page.answers.has(url.pathname)) return null;
  const answer = page.answers.get(url.pathname);
  page.answers.delete(url.pathname);
  if (Date.now() - page.startedAt > EARLY_ANSWER_MAX_AGE_MS) return null;
  const response = await answer;
  if (url.pathname === EARLY_BOOTSTRAP) {
    await page.company;
    // A confirmed 401 is an answer too: the visitor is signed out.
    if (!response || !(response.ok || response.status === 401)) return null;
  } else {
    const company = await page.company;
    const expectedId = event.request.headers.get("X-Expected-Company-Id");
    if (!response?.ok || !company || (expectedId && expectedId !== company.id)) return null;
  }
  // A write while the answer was on its way makes it out of date.
  return earlyPages.get(event.clientId) === page ? response : null;
}

async function answerApi(event, url) {
  return (await takeEarlyAnswer(event, url)) ?? networkOnlyApi(event.request);
}

async function navigationHandler(event) {
  const request = event.request;
  try {
    const preloaded = await event.preloadResponse;
    const response = preloaded || (await fetch(request.clone(), { cache: "no-store" }));
    if (response.ok) {
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("text/html")) {
        const cache = await caches.open(CACHE_VERSION);
        await cache.put("/", response.clone());
      }
      return response;
    }
    if (![502, 503, 504].includes(response.status)) return response;
    throw new Error("Network response not ok");
  } catch {
    const pinned = await (await caches.open(OFFLINE_SHELL_CACHE)).match("/");
    if (pinned) return pinned;
    const cached = await caches.match("/");
    if (cached) return cached;
    return new Response("Offline — please check your connection.", {
      status: 503,
      headers: { "Content-Type": "text/plain" },
    });
  }
}

// Chrome sometimes cuts off a stored file while it is still being streamed to
// the page. One lost start-up script leaves the page blank (12 of 1,574 opens
// measured), so the whole file is read before the page gets it.
async function readStoredAsset(cached) {
  try {
    const { status, statusText, headers } = cached;
    return new Response(await cached.arrayBuffer(), { status, statusText, headers });
  } catch {
    // An unreadable copy is downloaded again.
    return null;
  }
}

async function cacheFirstHashedAsset(request, event) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request) || await (await caches.open(OFFLINE_SHELL_CACHE)).match(request);
  const stored = cached && (await readStoredAsset(cached));
  if (stored) return stored;

  try {
    const response = await fetch(request.clone());
    const invalidResponse = rejectHtmlAssetResponse(response);
    if (invalidResponse) return invalidResponse;
    // Hand the file to the page now; it is stored while the page uses it.
    if (response.ok) {
      event.waitUntil(putBounded(cache, request, response.clone()).then(trimStaticCacheSoon).catch(() => {}));
    }
    return response;
  } catch {
    return new Response("Asset unavailable offline", {
      status: 503,
      headers: { "Content-Type": "text/plain" },
    });
  }
}

async function networkFirstAsset(request, fetchCache = "no-store") {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const response = await fetch(request.clone(), { cache: fetchCache });
    const invalidResponse = rejectHtmlAssetResponse(response);
    if (invalidResponse) return invalidResponse;
    if (response.ok) await putBounded(cache, request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response("Asset unavailable offline", {
      status: 503,
      headers: { "Content-Type": "text/plain" },
    });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request.clone())
    .then(async (response) => {
      if (response.ok) {
        const contentType = response.headers.get("content-type") || "";
        if (!contentType.includes("text/html")) {
          await putBounded(cache, request, response.clone());
        }
      }
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  const networkResponse = await fetchPromise;
  if (networkResponse) return networkResponse;
  return new Response("Asset unavailable", {
    status: 503,
    headers: { "Content-Type": "text/plain" },
  });
}

self.addEventListener("sync", (event) => {
  if (event.tag === "erp-sync") {
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => client.postMessage({ type: "TRIGGER_SYNC" }));
      })
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  try {
    const data = event.data.json();
    event.waitUntil(
      self.registration.showNotification(data.title || "ERP Notification", {
        body: data.body || "",
        icon: "/dakzo-favicon-v2.png",
        tag: data.tag || "erp-notification",
        data: {
          notificationId: Number.isSafeInteger(data.notificationId) ? data.notificationId : null,
          companyId: Number.isSafeInteger(data.companyId) ? data.companyId : null,
        },
      })
    );
  } catch {
    // Ignore malformed push payloads.
  }
});

/** A push tap is an explicit user action; never navigate/reload on push receipt. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const detail = event.notification.data || {};
  const id = Number.isSafeInteger(detail.notificationId) && detail.notificationId > 0
    ? detail.notificationId : null;
  const companyId = Number.isSafeInteger(detail.companyId) && detail.companyId > 0
    ? detail.companyId : null;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.focus();
      existing.postMessage({ type: "DAKZO_PUSH_OPEN", notificationId: id, companyId });
      return;
    }
    const url = id ? "/?dakzoNotification=" + id + (companyId ? "&dakzoCompany=" + companyId : "") : "/";
    await self.clients.openWindow(url);
  })());
});
