/**
 * The desktop app moves between the cloud and the offline copy by itself
 * (desktop/offline/cloudWatch.js), never takes away a page somebody is using,
 * and says in its top bar what it is doing (desktop/offline/statusText.js).
 */
import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { createCloudWatch, sameScreen } = require("../desktop/offline/cloudWatch.js");
const { barStatus, statusText } = require("../desktop/offline/statusText.js");
const { offlineItems } = require("../desktop/offline/menu.js");

const cloudUrl = "https://cloud.example";
const localUrl = "http://127.0.0.1:5179";

function watchFixture({ online = false, ready = true, move = false, at = `${cloudUrl}/sales` } = {}) {
  const state = { online, ready, url: at, unsent: 0 };
  const askToMove = vi.fn(async () => move);
  const syncNow = vi.fn();
  const load = (url: string) => {
    state.url = url;
    return watch.opened();
  };
  const watch = createCloudWatch({
    cloudUrl,
    copy: {
      enabled: () => true,
      ready: () => state.ready,
      url: () => localUrl,
      refresh: async () => state.ready,
      isCopyUrl: (url: string) => url.startsWith(localUrl),
    },
    page: () => ({ getURL: () => state.url, loadURL: load }),
    unsent: () => state.unsent,
    syncNow,
    askToMove,
    probe: async () => {
      if (!state.online) throw new Error("ERR_INTERNET_DISCONNECTED");
    },
  });
  const listeners = new Map<string, (...args: unknown[]) => void>();
  watch.watch({ on: (name: string, listener: () => void) => listeners.set(name, listener) });
  const typed = () => listeners.get("input-event")?.({}, { type: "keyDown" });
  const checks = async (count: number) => {
    for (let i = 0; i < count; i += 1) await watch.check();
  };
  const openScreen = async (path: string) => {
    state.url = new URL(path, state.url).href;
    listeners.get("did-navigate-in-page")?.({}, state.url, true);
    await vi.advanceTimersByTimeAsync(2_000);
  };
  return { state, askToMove, syncNow, watch, typed, checks, openScreen };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("when the internet goes", () => {
  it("moves a page opened without internet to the copy, also when the copy is ready later", async () => {
    const now = watchFixture();
    await now.watch.opened();
    expect(now.state.url).toBe(`${localUrl}/sales`);

    const later = watchFixture({ ready: false });
    await later.watch.opened();
    expect(later.state.url).toBe(`${cloudUrl}/sales`);
    later.state.ready = true;
    await later.watch.copyReady();
    expect(later.state.url).toBe(`${localUrl}/sales`);
  });

  it("stays on the cloud while it answers", async () => {
    const { state, askToMove, watch, checks } = watchFixture({ online: true });
    await watch.opened();
    await watch.copyReady();
    await checks(4);
    expect(state.url).toBe(`${cloudUrl}/sales`);
    expect(askToMove).not.toHaveBeenCalled();
  });

  it("moves an unused page without a question, at the second missed answer", async () => {
    const { state, askToMove, checks } = watchFixture();
    await checks(1);
    expect(state.url).toBe(`${cloudUrl}/sales`);
    await checks(1);
    expect(state.url).toBe(`${localUrl}/sales`);
    expect(askToMove).not.toHaveBeenCalled();
  });

  it("asks once per outage before replacing a page in use, and moves at the next screen", async () => {
    const { state, askToMove, typed, checks, openScreen } = watchFixture();
    typed();
    await checks(4);
    expect(askToMove).toHaveBeenCalledTimes(1);
    expect(state.url).toBe(`${cloudUrl}/sales`);
    await openScreen("/customers");
    expect(state.url).toBe(`${localUrl}/customers`);
  });

  it("moves a page in use when the person agrees", async () => {
    const { state, typed, checks } = watchFixture({ move: true });
    typed();
    await checks(2);
    expect(state.url).toBe(`${localUrl}/sales`);
  });
});

describe("when the internet is back", () => {
  async function offline() {
    const fixture = watchFixture({ online: true, at: `${localUrl}/sales` });
    await fixture.watch.opened();
    return fixture;
  }

  it("sends what was saved at once, then goes back to the cloud", async () => {
    const { state, syncNow, checks } = await offline();
    state.unsent = 2;
    await checks(3);
    expect(syncNow).toHaveBeenCalledTimes(1);
    expect(state.url).toBe(`${localUrl}/sales`);
    state.unsent = 0;
    await checks(1);
    expect(state.url).toBe(`${cloudUrl}/sales`);
  });

  it("does not stay on the copy for good because of entries the cloud keeps refusing", async () => {
    const { state, checks } = await offline();
    state.unsent = 1;
    await checks(8);
    expect(state.url).toBe(`${cloudUrl}/sales`);
  });

  it("leaves a page in use alone until another screen is opened", async () => {
    const { state, typed, checks, openScreen } = await offline();
    typed();
    await checks(5);
    expect(state.url).toBe(`${localUrl}/sales`);
    await openScreen("/customers");
    expect(state.url).toBe(`${cloudUrl}/customers`);
  });

  it("does not take a filter on the same screen for another screen", async () => {
    const { state, typed, checks, openScreen } = await offline();
    typed();
    await checks(3);
    await openScreen("/sales?from=today");
    expect(state.url).toBe(`${localUrl}/sales?from=today`);
  });

  it("opens the cloud from the no-connection page", async () => {
    const { state, checks } = watchFixture({ online: true, at: "file:///app/offline.html" });
    await checks(1);
    expect(state.url).toBe(cloudUrl);
  });

  it("stays on the office main PC until somebody signed in there", async () => {
    const { state, watch, checks, openScreen } = watchFixture({ online: true });
    watch.visit(`${localUrl}/`);
    await openScreen("/login");
    await checks(4);
    expect(state.url).toBe(`${localUrl}/login`);
    await openScreen("/dashboard");
    expect(state.url).toBe(`${cloudUrl}/dashboard`);
  });
});

it("opens the same screen on the other side, but not a record or a filter", () => {
  expect(sameScreen(`${cloudUrl}/factory/dispatch`)).toBe("/factory/dispatch");
  for (const path of ["/vouchers/12", "/sales?id=4", "/login"]) expect(sameScreen(cloudUrl + path)).toBe("/");
  expect(sameScreen("")).toBe("/");
});

describe("what the top bar says", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  const mode = (status: object | null, more: object = {}) => ({
    enabled: true,
    available: true,
    status: () => status,
    problem: () => null,
    progress: () => null,
    ...more,
  });
  const copy = (more: object = {}) => mode({ copyComplete: true, lastSyncAt: "2026-12-30T11:58:00Z", ...more });
  const bar = (localMode: object, more: object = {}) => {
    const { tone, text } = barStatus({ localMode, online: true, onCopy: false, now, ...more });
    return `${tone}: ${text}`;
  };
  const failing = (code: string, status: object | null = null) => mode(status, { problem: () => code });

  it("follows the copy from its first download to its last sync", () => {
    expect(bar(mode(null))).toBe("busy: Preparing the offline copy");
    expect(bar(mode(null, { progress: () => ({ done: 45, total: 590 }) }))).toBe("busy: Downloading your data · 7%");
    expect(bar(copy())).toBe("good: Synced 2 min ago");
    expect(bar(copy({ lastSyncAt: "2026-12-30T07:00:00Z" }))).toBe("good: Synced 5 h ago");
    expect(bar(copy({ outbox: [{ status: "pending", count: 3 }] }))).toBe("busy: Sending 3 entries");
    expect(bar(mode(null, { enabled: false }))).toBe("good: Online");
  });

  it("says when the internet is down and what still has to be sent", () => {
    const waiting = copy({ outbox: [{ status: "waiting", count: 1 }] });
    expect(bar(waiting, { online: false, onCopy: true })).toBe("offline: Working offline · 1 entry to send");
    expect(bar(copy(), { onCopy: true, onOffice: true })).toBe("offline: Working in the office main PC");
    expect(bar(copy(), { online: false })).toBe("offline: No internet");
  });

  it("asks for attention only when a person has to do something", () => {
    expect(bar(copy({ conflicts: [{}, {}] }))).toBe("attention: 2 entries need your decision");
    expect(bar(failing("PC_SYNC_CLOUD_REFUSED", { needsLogin: true }))).toBe(
      "attention: Sign in again to keep syncing"
    );
    expect(bar(copy({ signInNeeded: [{ username: "rana", entries: 2 }] }))).toBe(
      "attention: rana must sign in to send their entries"
    );
    expect(bar(failing("PC_DISK_SPACE_LOW"))).toBe("attention: Offline copy needs attention");
    expect(bar(failing("PC_SYNC_CLOUD_REFUSED"))).toBe("busy: Preparing the offline copy");
    expect(bar(failing("PC_LOCAL_SCHEMA_MISMATCH"))).toBe("busy: Waiting for the app update");
  });

  it("reports a problem before anything else in its details", () => {
    expect(statusText(failing("PC_AGENT_STOPPED", { copyComplete: true }))).toContain("problem");
    expect(statusText(copy())).toContain("ready");
    expect(statusText(mode(null, { progress: () => ({ done: 45, total: 590 }) }))).toContain("45 of 590");
    expect(statusText(failing("PC_SYNC_TWO_FACTOR_REQUIRED", { needsLogin: true }))).toContain("two-step");
    expect(statusText(failing("OFFLINE_PC_SYNC_DISABLED"))).toContain("does not offer");
  });

  it("needs nothing from the menu: no switch, no sync, no way back to choose", () => {
    const office = { sharing: () => false, client: { enabled: () => false } };
    const labels = (localMode: object) =>
      offlineItems({ localMode, office }).flatMap((item: { label?: string }) => item.label ?? []);
    expect(labels(mode(null, { available: false, enabled: false }))).toEqual([]);
    expect(labels(copy())).toEqual(["Offline copy…", "Office and offline"]);
    expect(labels(copy({ conflicts: [{}] }))).toEqual(["Offline copy…", "Held entries (1)…", "Office and offline"]);
  });
});
