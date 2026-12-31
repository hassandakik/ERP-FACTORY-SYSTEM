/**
 * The service worker (client/public/sw.js) executed in a sandbox with fake
 * caches: activation enables navigation preload and drops older versioned ERP
 * caches only, navigations use the preloaded response and keep the HTML shell
 * in the current versioned cache (served when offline), and API requests go
 * to the network with no-store and are never cached (Retail photos revalidate
 * through the HTTP cache but are never served stale offline). Opening a page
 * starts the sign-in and Factory access reads early and hands them to that page.
 */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { defined } from "@shared/defined";

type Handler = (event: Record<string, unknown>) => void;
const ORIGIN = "https://erp.example";

/** The worker resolves relative URLs against its own origin. */
class WorkerRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(typeof input === "string" && input.startsWith("/") ? ORIGIN + input : input, init);
  }
}

/** Node's Request refuses mode "navigate", so a browser navigation is described directly. */
function navigationRequest(path: string) {
  const request = {
    url: ORIGIN + path,
    method: "GET",
    mode: "navigate",
    cache: "default",
    headers: new Headers(),
    clone: () => request,
  };
  return request;
}

function loadServiceWorker(cacheNames: string[] = []) {
  const handlers = new Map<string, Handler>();
  const stores = new Map<string, Map<string, Response>>(cacheNames.map((name) => [name, new Map()]));
  const caches = {
    open: vi.fn(async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = defined(stores.get(name), "store");
      return {
        put: async (key: string | Request, value: Response) =>
          void store.set(typeof key === "string" ? key : new URL(key.url).pathname, value),
        match: async (key: string | Request) => store.get(typeof key === "string" ? key : new URL(key.url).pathname),
        addAll: async (requests: Request[]) => {
          for (const item of requests) store.set(new URL(item.url).pathname, new Response("prepared asset"));
        },
        keys: async () => [...store.keys()].map((key) => new WorkerRequest(key)),
        delete: async (key: string | Request) =>
          store.delete(typeof key === "string" ? key : new URL(key.url).pathname),
      };
    }),
    keys: vi.fn(async () => [...stores.keys()]),
    delete: vi.fn(async (name: string) => stores.delete(name)),
    match: vi.fn(async (key: string) => {
      for (const store of stores.values()) if (store.has(key)) return store.get(key);
      return undefined;
    }),
  };
  const fetch = vi.fn(async (_request: Request, _init?: RequestInit) => new Response("network"));
  const enablePreload = vi.fn(async () => undefined);
  runInNewContext(readFileSync("client/public/sw.js", "utf8"), {
    self: {
      location: { origin: ORIGIN },
      registration: { navigationPreload: { enable: enablePreload }, showNotification: vi.fn() },
      clients: { claim: vi.fn(async () => undefined), matchAll: vi.fn(async () => []) },
      skipWaiting: vi.fn(),
      addEventListener: (name: string, handler: Handler) => handlers.set(name, handler),
    },
    caches,
    fetch,
    URL,
    Request: WorkerRequest,
    Response,
    Headers,
    console,
    setTimeout,
    Date,
  });
  const fire = async (name: string, extra: Record<string, unknown> = {}) => {
    const waits: Array<Promise<unknown>> = [];
    let response: Promise<Response> | undefined;
    defined(
      handlers.get(name),
      "handlers.get(name)"
    )({
      ...extra,
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
      respondWith: (value: Promise<Response>) => (response = value),
    });
    await Promise.all(waits);
    return response;
  };
  return { fire, fetch, caches, stores, enablePreload };
}

const isVersionedErpCache = (name: string) => /^erp-v\d+$/.test(name);

describe("service worker", () => {
  it("enables navigation preload and keeps only the current versioned ERP cache", async () => {
    const sw = loadServiceWorker(["erp-v1", "erp-static-old", "hmd-force-update-keep", "third-party"]);
    await sw.fire("install");
    const current = [...sw.stores.keys()].filter(isVersionedErpCache).filter((name) => name !== "erp-v1");
    expect(current).toHaveLength(1);
    await sw.fire("activate");
    expect(sw.enablePreload).toHaveBeenCalledTimes(1);
    expect([...sw.stores.keys()].sort()).toEqual([current[0], "hmd-force-update-keep", "third-party"].sort());
  });

  it("serves navigations from the preloaded response and keeps the shell for offline use", async () => {
    const sw = loadServiceWorker();
    const html = () => new Response("<html>shell</html>", { headers: { "content-type": "text/html" } });
    const navigate = (preloadResponse: Promise<Response | undefined>) =>
      sw.fire("fetch", {
        request: navigationRequest("/factory/daybook"),
        preloadResponse,
      });

    const preloaded = defined(await navigate(Promise.resolve(html())), "preloaded");
    expect(await preloaded.text()).toBe("<html>shell</html>");
    expect(sw.fetch).not.toHaveBeenCalled();
    const shellCache = [...sw.stores.entries()].find(([name]) => isVersionedErpCache(name));
    expect(shellCache?.[1].has("/")).toBe(true);

    sw.fetch.mockResolvedValueOnce(html());
    await navigate(Promise.resolve(undefined));
    expect(sw.fetch.mock.calls[0][1]).toEqual({ cache: "no-store" });

    sw.fetch.mockRejectedValueOnce(new Error("offline"));
    const offline = defined(await navigate(Promise.resolve(undefined)), "offline");
    expect(await offline.text()).toBe("<html>shell</html>");
  });

  it("leaves the page where an AI assistant asks for permission to the browser", async () => {
    const sw = loadServiceWorker();
    const request = navigationRequest("/oauth/authorize?client_id=claude");
    expect(await sw.fire("fetch", { request, preloadResponse: Promise.resolve(undefined) })).toBeUndefined();
    expect(sw.fetch).not.toHaveBeenCalled();
    expect(sw.stores.size).toBe(0);
  });

  it("keeps a prepared public app shell separate from ordinary cache eviction", async () => {
    const sw = loadServiceWorker();
    const entry = "/assets/index-abcdef.js";
    const asset = "/assets/viewer-abcdef.js";
    const shell = `<html><script type="module" src="${entry}"></script></html>`;
    const reply = vi.fn();
    sw.fetch.mockResolvedValueOnce(new Response(shell, { headers: { "content-type": "text/html" } }));
    await sw.fire("message", {
      data: { type: "PREPARE_OFFLINE_SHELL", entry, assets: [asset] },
      ports: [{ postMessage: reply }],
    });
    expect(reply).toHaveBeenLastCalledWith({ ready: true });
    await sw.fire("activate");
    for (const [name, store] of sw.stores) if (isVersionedErpCache(name)) store.clear();
    sw.fetch.mockRejectedValueOnce(new Error("offline"));
    const offline = await sw.fire("fetch", { request: navigationRequest("/daybook") });
    expect(await defined(offline, "offline response").text()).toBe(shell);
    const chunk = await sw.fire("fetch", { request: new Request(ORIGIN + asset) });
    expect(await defined(chunk, "asset response").text()).toBe("prepared asset");
    await sw.fire("message", {
      data: { type: "PREPARE_OFFLINE_SHELL", entry, assets: ["/api/accounts"] },
      ports: [{ postMessage: reply }],
    });
    expect(reply).toHaveBeenLastCalledWith({ ready: false });
  });

  it("gives the page a stored script only once the whole file has been read", async () => {
    const sw = loadServiceWorker();
    const path = "/assets/index-abcdef.js";
    const open = async () => defined(await sw.fire("fetch", { request: new Request(ORIGIN + path) }), "asset response");
    sw.fetch.mockResolvedValueOnce(new Response("start()", { headers: { "content-type": "text/javascript" } }));
    await (await open()).text();
    const store = defined(
      [...sw.stores.entries()].find(([name]) => isVersionedErpCache(name)),
      "current cache"
    )[1];
    const kept = defined(store.get(path), "stored script");

    const answer = await open();
    expect(kept.bodyUsed).toBe(true);
    expect(answer).not.toBe(kept);
    expect(answer.headers.get("content-type")).toBe("text/javascript");
    expect(await answer.text()).toBe("start()");
    expect(sw.fetch).toHaveBeenCalledTimes(1);

    // The stored copy above is used up, so it can no longer be read: download it again.
    sw.fetch.mockResolvedValueOnce(new Response("start again()"));
    expect(await (await open()).text()).toBe("start again()");
    expect(sw.fetch).toHaveBeenCalledTimes(2);
  });

  it("sends API reads to the network with no-store and never caches them", async () => {
    const sw = loadServiceWorker();
    const api = () => sw.fire("fetch", { request: new Request(`${ORIGIN}/api/companies`) });
    expect(await defined(await api(), "(await api())").text()).toBe("network");
    expect(sw.fetch.mock.calls[0][1]).toEqual({ cache: "no-store" });
    expect(sw.caches.open).not.toHaveBeenCalled();
    expect(sw.caches.match).not.toHaveBeenCalled();

    sw.fetch.mockRejectedValueOnce(new Error("offline"));
    const offline = defined(await api(), "offline");
    expect(offline.status).toBe(503);
    expect(await offline.json()).toEqual({ error: "Offline", offline: true });
  });

  it("revalidates label banners instead of downloading them in full every time", async () => {
    const sw = loadServiceWorker();
    const get = (path: string) => sw.fire("fetch", { request: new Request(ORIGIN + path) });
    const lastFetchInit = () => sw.fetch.mock.calls.at(-1)?.[1];
    const banner = () => new Response("jpg", { headers: { "content-type": "image/jpeg" } });

    sw.fetch.mockResolvedValueOnce(banner());
    await get("/labels/hmd-purple.jpg?t=17&banner=v3&c=4");
    expect(lastFetchInit()).toEqual({ cache: "no-cache" });

    // Private artwork never bypasses the server after losing connectivity.
    sw.fetch.mockRejectedValueOnce(new Error("offline"));
    const offline = defined(await get("/labels/hmd-purple.jpg?t=17&banner=v3&c=4"), "offline banner");
    expect(offline.status).toBe(503);
    expect(sw.caches.open).not.toHaveBeenCalled();

    // Retired bundled artwork is never cached or revalidated.
    sw.fetch.mockResolvedValueOnce(banner());
    await get("/labels/hmd-purple.jpg");
    expect(lastFetchInit()).toEqual({ cache: "no-store" });
  });

  it("revalidates Retail photos but never serves a stale private photo offline", async () => {
    const sw = loadServiceWorker();
    const get = (path: string, cache: RequestCache = "default") =>
      sw.fire("fetch", { request: new Request(ORIGIN + path, { cache }) });
    const lastFetchInit = () => sw.fetch.mock.calls.at(-1)?.[1];

    await get("/api/retail/media/5?v=2&size=thumb");
    expect(lastFetchInit()).toEqual({ cache: "no-cache" });
    await get("/api/retail/media/5?v=2", "reload");
    expect(lastFetchInit()).toEqual({ cache: "reload" });
    // Only the photo URL itself revalidates; other Retail API paths stay network-only.
    await get("/api/retail/products-page");
    expect(lastFetchInit()).toEqual({ cache: "no-store" });
    await get("/api/retail/media/5/extra");
    expect(lastFetchInit()).toEqual({ cache: "no-store" });
    expect(sw.caches.open).not.toHaveBeenCalled();

    sw.fetch.mockRejectedValueOnce(new Error("offline"));
    expect(defined(await get("/api/retail/media/5?v=2"), '(await get("/api/retail/media...').status).toBe(503);
  });

  describe("early start-up reads", () => {
    const PAGE = "page-1";
    const FACTORY_READS = ["/api/factory/my-access", "/api/factory/settings", "/api/my-permissions"];
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const bootstrap = (companyType = "factory") => ({ companyId: 7, company: { companyType } });

    function openWorker(answers: Record<string, () => Response> = {}) {
      const sw = loadServiceWorker();
      sw.fetch.mockImplementation(async (input: Request) => {
        const path = new URL(input.url).pathname;
        return answers[path]?.() ?? (path === "/api/bootstrap" ? json(bootstrap()) : json({ from: path }));
      });
      const asked = () => sw.fetch.mock.calls.map(([input]) => new URL(input.url).pathname);
      const open = (path: string) =>
        sw.fire("fetch", {
          request: navigationRequest(path),
          resultingClientId: PAGE,
          preloadResponse: Promise.resolve(new Response("<html></html>", { headers: { "content-type": "text/html" } })),
        });
      const read = (path: string, clientId = PAGE, headers: Record<string, string> = {}) =>
        sw.fire("fetch", { clientId, request: new Request(ORIGIN + path, { headers }) });
      return { sw, asked, open, read };
    }

    it("asks for the sign-in and Factory access while the page opens, and hands each answer over once", async () => {
      const { sw, asked, open, read } = openWorker();
      await open("/factory/daybook");
      expect(asked().sort()).toEqual(["/api/bootstrap", ...FACTORY_READS].sort());

      const first = defined(await read("/api/bootstrap"), "bootstrap");
      expect(await first.json()).toEqual(bootstrap());
      const access = defined(await read(FACTORY_READS[0]), "access");
      expect(await access.json()).toEqual({ from: FACTORY_READS[0] });
      expect(asked()).toHaveLength(4);

      await read("/api/bootstrap");
      expect(asked()).toHaveLength(5);
      // Private answers never reach a cache.
      for (const store of sw.stores.values()) expect([...store.keys()]).toEqual(["/"]);
    });

    it("reads Factory access on other pages only for a Factory company", async () => {
      const factory = openWorker();
      await factory.open("/vouchers");
      expect(factory.asked()).toHaveLength(4);
      const erp = openWorker({ "/api/bootstrap": () => json(bootstrap("erp")) });
      await erp.open("/vouchers");
      expect(erp.asked()).toEqual(["/api/bootstrap"]);
      const login = openWorker();
      await login.open("/login");
      expect(login.asked()).toEqual([]);
    });

    it("drops the answers on any write, so a sign-in or company switch is never answered from before it", async () => {
      const { sw, asked, open, read } = openWorker();
      const write = (path: string) =>
        sw.fire("fetch", { clientId: "other", request: new Request(ORIGIN + path, { method: "POST" }) });
      await open("/factory/daybook");
      await write("/api/screen-feed/control/tab-heartbeat");
      await read("/api/bootstrap");
      expect(asked()).toHaveLength(4);
      await write("/api/auth/set-company");
      await read(FACTORY_READS[0]);
      expect(asked()).toHaveLength(5);
    });

    it("asks the server for another page, another company, a failed read or an old answer", async () => {
      const { asked, open, read } = openWorker({ [FACTORY_READS[1]]: () => json({ message: "no" }, 500) });
      await open("/factory/daybook");
      await read("/api/bootstrap", "page-2");
      expect(asked()).toHaveLength(5);
      await read(FACTORY_READS[0], PAGE, { "X-Expected-Company-Id": "8" });
      expect(asked()).toHaveLength(6);
      await read(FACTORY_READS[1]);
      expect(asked()).toHaveLength(7);

      const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31_000);
      try {
        await read("/api/bootstrap");
        expect(asked()).toHaveLength(8);
      } finally {
        later.mockRestore();
      }
    });

    it("passes a confirmed signed-out answer on", async () => {
      const { asked, open, read } = openWorker({ "/api/bootstrap": () => json({ message: "Unauthorized" }, 401) });
      await open("/daybook");
      expect(defined(await read("/api/bootstrap"), "bootstrap").status).toBe(401);
      expect(asked()).toEqual(["/api/bootstrap"]);
    });
  });
});
