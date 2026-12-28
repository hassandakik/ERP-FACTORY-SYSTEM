// Full offline mode (Phase A3): the PC's connection to the cloud, signed in as
// the person using the PC. Only the cookie of that sign-in is kept, in memory;
// the desktop app may store it with the operating system's protected storage.

import { PcSyncAgentError } from "./syncAgent.mjs";

// A first copy is thousands of reads. The cloud allows each person a number of
// requests per minute (600) and the same person may be working in it, so the
// copy keeps to about half of that and waits when it is told to slow down.
const COPY_PATH = "/api/offline/pc-sync/snapshot";
const COPY_INTERVAL_MS = 200;
const SLOW_DOWN_WAITS = 5;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs `read` at most once per interval, and again after a pause when the answer is 429. */
export function createPacedReader({ intervalMs = COPY_INTERVAL_MS, wait = pause, now = Date.now } = {}) {
  let next = 0;
  return async function paced(read) {
    for (let waits = 0; ; waits += 1) {
      const ahead = next - now();
      if (ahead > 0) await wait(ahead);
      next = now() + intervalMs;
      const res = await read();
      if (res.status !== 429 || waits >= SLOW_DOWN_WAITS) return res;
      await wait(15_000);
    }
  };
}

/**
 * @param {string} baseUrl e.g. https://www.hmdinternationalgroup.com
 * @param {{ fetch?: typeof fetch, cookie?: string, timeoutMs?: number }} [options]
 */
export function createCloudClient(baseUrl, { fetch: doFetch = fetch, cookie = "", timeoutMs = 60_000 } = {}) {
  const origin = new URL(baseUrl);
  if (origin.protocol !== "https:" && origin.hostname !== "127.0.0.1" && origin.hostname !== "localhost") {
    throw new PcSyncAgentError("PC_SYNC_CLOUD_URL_INSECURE");
  }
  let sessionCookie = cookie;
  const paced = createPacedReader();

  async function call(method, path, { query, body, bytes, headers: extra } = {}) {
    if (!path.startsWith("/api/")) throw new PcSyncAgentError("PC_SYNC_CLOUD_PATH_INVALID");
    const url = new URL(path, origin);
    for (const [name, value] of Object.entries(query ?? {})) {
      if (value != null) url.searchParams.set(name, String(value));
    }
    if (url.origin !== origin.origin) throw new PcSyncAgentError("PC_SYNC_CLOUD_PATH_INVALID");
    const res = await doFetch(url, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
        ...(bytes ? { "content-type": "application/octet-stream" } : {}),
        ...(extra ?? {}),
        ...(sessionCookie ? { cookie: sessionCookie } : {}),
      },
      body: bytes ?? (body ? JSON.stringify(body) : undefined),
    });
    const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    if (setCookies.length) sessionCookie = setCookies.map((c) => c.split(";")[0]).join("; ");
    let json;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, body: json };
  }

  return {
    get: (path, query) =>
      path === COPY_PATH ? paced(() => call("GET", path, { query })) : call("GET", path, { query }),
    post: (path, body, headers = {}) => call("POST", path, { body: body ?? {}, headers }),
    /** Sends raw bytes (a file) with the given headers. */
    postBytes: (path, bytes, headers) => call("POST", path, { bytes, headers }),
    /** Signs in; returns the user id. */
    async login(username, password) {
      const res = await call("POST", "/api/auth/login", { body: { username, password } });
      if (res.status !== 200) throw new PcSyncAgentError("PC_SYNC_LOGIN_REFUSED", { status: res.status });
      // Accounts that must use two-step verification (Owner, Admin, Developer)
      // cannot connect a PC: connect it with the staff account that works there.
      if (res.body?.twoFactorRequired === true) {
        throw new PcSyncAgentError("PC_SYNC_TWO_FACTOR_REQUIRED", { status: res.status });
      }
      const me = await call("GET", "/api/auth/me");
      const userId = me.body?.id ?? me.body?.user?.id;
      if (me.status !== 200 || typeof userId !== "string") {
        throw new PcSyncAgentError("PC_SYNC_LOGIN_REFUSED", { status: me.status });
      }
      return userId;
    },
    cookie: () => sessionCookie,
  };
}
