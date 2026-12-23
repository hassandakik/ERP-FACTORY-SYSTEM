/**
 * When a page file does not load, the app reloads only if the server runs a
 * newer build than the tab. The same build, or no answer, keeps the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LOADED = "0123456789abcdef0123456789abcdef01234567";

// The "newer build seen" flag lasts for the life of a tab, so each test opens a new one.
async function openTab() {
  vi.resetModules();
  const build = await import("@/lib/newerBuild");
  const { importWithRetry } = await import("@/lib/lazyRetry");
  return { ...build, importWithRetry };
}

function serverAnswers(body: unknown, status = 200) {
  return vi.spyOn(window, "fetch").mockImplementation(async () => new Response(JSON.stringify(body), { status }));
}

describe("newer build check", () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps the page when the server still runs the build this tab loaded", async () => {
    const tab = await openTab();
    serverAnswers({ version: LOADED.slice(0, 8) });
    expect(await tab.checkForNewerBuild(LOADED)).toBe(false);
    expect(tab.isNewerBuildSeen()).toBe(false);
  });

  it("asks for a reload when a deploy replaced the build, and remembers it", async () => {
    const tab = await openTab();
    const fetchSpy = serverAnswers({ version: "fedcba98" });
    expect(await tab.checkForNewerBuild(LOADED)).toBe(true);
    expect(await tab.checkForNewerBuild(LOADED)).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an error answer", 503, { version: "fedcba98" }],
    ["an answer without a version", 200, {}],
    ["a development server", 200, { version: "dev" }],
  ])("keeps the page on %s", async (_case, status, body) => {
    const tab = await openTab();
    serverAnswers(body, status);
    expect(await tab.checkForNewerBuild(LOADED)).toBe(false);
  });

  it("keeps the page when the server cannot be reached", async () => {
    const tab = await openTab();
    vi.spyOn(window, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await tab.checkForNewerBuild(LOADED)).toBe(false);
  });

  it("stops waiting for a server that never answers", async () => {
    const tab = await openTab();
    vi.useFakeTimers();
    vi.spyOn(window, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        })
    );
    const answer = tab.checkForNewerBuild(LOADED);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await answer).toBe(false);
  });

  it("learns of a newer build from the regular update check", async () => {
    const tab = await openTab();
    const { isNewBuildVersion } = await import("@/buildInfoWatch");
    const firstSeen = { current: null };
    expect(isNewBuildVersion("01234567", firstSeen)).toBe(false);
    expect(isNewBuildVersion("01234567", firstSeen)).toBe(false);
    expect(tab.isNewerBuildSeen()).toBe(false);
    expect(isNewBuildVersion("fedcba98", firstSeen)).toBe(true);
    expect(tab.isNewerBuildSeen()).toBe(true);
  });

  it("does not retry a page file once a newer build is known", async () => {
    const tab = await openTab();
    tab.markNewerBuildSeen();
    const load = vi.fn().mockRejectedValue(new TypeError("Failed to fetch dynamically imported module"));
    await expect(tab.importWithRetry(load)).rejects.toThrow(/dynamically imported/);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
