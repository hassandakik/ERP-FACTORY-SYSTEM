/**
 * The browser smoke suites used to report a rejected sign-in as
 * "Waiting failed: 45000ms exceeded" against whichever route came next,
 * because nothing inspected the sign-in response. That is what made the login
 * flood guard's 429 look like random, wandering UI flakiness.
 *
 * These tests pin the guard that replaced it: the rejection is named, and the
 * wait stops as soon as the server has said no instead of burning its timeout.
 */
import { describe, expect, it, vi } from "vitest";
import { parse } from "yaml";

import { classifyChanges } from "../scripts/ci-classify-changes.mjs";
import {
  awaitAuthenticatedShell,
  signInWithOneRetry,
  watchSignInResponses,
} from "../scripts/lib/browser-smoke-signin.mjs";

type Listener = (response: unknown) => void;

/** Minimal Puppeteer page stand-in: only `on`/`off` for "response" are used. */
function fakePage() {
  const listeners = new Set<Listener>();
  return {
    on(event: string, listener: Listener) {
      if (event === "response") listeners.add(listener);
    },
    off(event: string, listener: Listener) {
      if (event === "response") listeners.delete(listener);
    },
    emit(response: unknown) {
      for (const listener of [...listeners]) listener(response);
    },
    get listenerCount() {
      return listeners.size;
    },
  };
}

function fakeResponse({
  url = "http://127.0.0.1:5000/api/auth/login",
  method = "POST",
  status = 429,
  statusText = "Too Many Requests",
}: { url?: string; method?: string; status?: number; statusText?: string } = {}) {
  return {
    url: () => url,
    status: () => status,
    statusText: () => statusText,
    ok: () => status >= 200 && status < 300,
    request: () => ({ method: () => method }),
  };
}

describe("browser smoke sign-in guard", () => {
  it("names a rejected sign-in instead of letting the shell wait time out", async () => {
    const page = fakePage();
    const signIn = watchSignInResponses(page);

    page.emit(fakeResponse({ status: 429, statusText: "Too Many Requests" }));

    // A shell wait that never settles stands in for the app that will never render.
    await expect(awaitAuthenticatedShell(signIn, new Promise(() => undefined))).rejects.toThrow(
      /sign-in rejected by the server \(429 Too Many Requests\)/
    );
    signIn.stop();
  });

  it("stops waiting as soon as the rejection arrives, without the shell settling", async () => {
    const page = fakePage();
    const signIn = watchSignInResponses(page);
    const neverSettles = new Promise<void>(() => undefined);

    const pending = awaitAuthenticatedShell(signIn, neverSettles);
    page.emit(fakeResponse({ status: 429 }));

    await expect(pending).rejects.toThrow(/sign-in rejected/);
    signIn.stop();
  });

  it("passes a successful sign-in straight through", async () => {
    const page = fakePage();
    const signIn = watchSignInResponses(page);

    page.emit(fakeResponse({ status: 200, statusText: "OK" }));

    await expect(awaitAuthenticatedShell(signIn, Promise.resolve())).resolves.toBeUndefined();
    expect(signIn.rejection).toBeNull();
    signIn.stop();
  });

  it("surfaces a genuine shell failure unchanged when the sign-in was accepted", async () => {
    const page = fakePage();
    const signIn = watchSignInResponses(page);
    const timeout = new Error("Waiting failed: 45000ms exceeded");

    await expect(awaitAuthenticatedShell(signIn, Promise.reject(timeout))).rejects.toBe(timeout);
    signIn.stop();
  });

  it("ignores responses that are not a failed login POST", async () => {
    const page = fakePage();
    const signIn = watchSignInResponses(page);

    page.emit(fakeResponse({ method: "GET", status: 429 }));
    page.emit(fakeResponse({ url: "http://127.0.0.1:5000/api/auth/logout", status: 429 }));
    page.emit(fakeResponse({ url: "http://127.0.0.1:5000/api/user/companies", status: 500 }));

    expect(signIn.rejection).toBeNull();
    await expect(awaitAuthenticatedShell(signIn, Promise.resolve())).resolves.toBeUndefined();
    signIn.stop();
  });

  it("keeps the first rejection and detaches its listener on stop", async () => {
    const page = fakePage();
    const signIn = watchSignInResponses(page);

    page.emit(fakeResponse({ status: 429, statusText: "Too Many Requests" }));
    page.emit(fakeResponse({ status: 503, statusText: "Service Unavailable" }));
    expect(signIn.rejection).toBe("429 Too Many Requests");

    expect(page.listenerCount).toBe(1);
    signIn.stop();
    expect(page.listenerCount).toBe(0);
  });

  it("is covered by the UI Quality mobile change classifier", async () => {
    const { readFile } = await import("node:fs/promises");
    const workflow = parse(await readFile(".github/workflows/pr-checks.yml", "utf8"));

    // The suites that consume this helper only run when the classifier marks a
    // change "mobile". Without the helper's own path there, a PR touching only
    // this file would skip the browser job that exercises its real Puppeteer
    // integration.
    expect(classifyChanges(["scripts/lib/browser-smoke-signin.mjs"]).mobile).toBe(true);
    expect(classifyChanges(["scripts/lib/unrelated-helper.mjs"]).mobile).toBe(false);

    const changes = workflow.jobs.changes;
    expect(changes.steps).toContainEqual(
      expect.objectContaining({ id: "filter", run: "node scripts/ci-classify-changes.mjs" })
    );
    expect(changes.outputs.mobile).toBe("${{ steps.filter.outputs.mobile }}");

    const browser = workflow.jobs["mobile-responsive"];
    expect([browser.needs].flat()).toEqual(["changes"]);
    // The job's condition ends by requiring the classifier's mobile output.
    expect(String(browser.if).trim().split("\n").at(-1)).toBe("&& (needs.changes.outputs.mobile == 'true')");
  });

  it("does not treat an uninspectable response as a rejection", async () => {
    const page = fakePage();
    const signIn = watchSignInResponses(page);

    page.emit({
      url: () => {
        throw new Error("detached frame");
      },
      request: () => ({ method: () => "POST" }),
    });

    expect(signIn.rejection).toBeNull();
    signIn.stop();
  });
});

describe("browser smoke sign-in retry", () => {
  const timeoutError = () => Object.assign(new Error("Waiting failed: 45000ms exceeded"), { name: "TimeoutError" });

  it("retries once when the first sign-in times out", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const attempt = vi.fn().mockRejectedValueOnce(timeoutError()).mockResolvedValueOnce("signed-in");
    await expect(signInWithOneRetry(attempt)).resolves.toBe("signed-in");
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("retrying once"));
    warn.mockRestore();
  });

  it("gives up after the one retry also times out", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const attempt = vi.fn().mockRejectedValue(timeoutError());
    await expect(signInWithOneRetry(attempt)).rejects.toThrow("45000ms exceeded");
    expect(attempt).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("never retries a rejected sign-in", async () => {
    const attempt = vi.fn().mockRejectedValue(new Error("sign-in rejected by the server (429 Too Many Requests)"));
    await expect(signInWithOneRetry(attempt)).rejects.toThrow("sign-in rejected");
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("does not retry a successful sign-in", async () => {
    const attempt = vi.fn().mockResolvedValue(undefined);
    await signInWithOneRetry(attempt);
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
