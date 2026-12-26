import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QUICK_LOOKUP_PATHS } from "./api/quickLookupPaths";
import { withReadDeadline } from "./readDeadline";

const [ledgerAccounts, bankAccounts] = QUICK_LOOKUP_PATHS;

/** A read that never answers; it only ends when its signal is aborted. */
const stall = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });

describe("read deadline", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("covers the account lists and the unread count", () => {
    expect([...QUICK_LOOKUP_PATHS]).toEqual(["/api/ledger-accounts", "/api/bank-accounts", "/api/chat/unread-count"]);
  });

  it.each([...QUICK_LOOKUP_PATHS])("%s recovers from a stalled read with a fresh signal", async (url) => {
    const signals: AbortSignal[] = [];
    const result = withReadDeadline<string>(url, undefined, async (signal) => {
      signals.push(signal);
      return signals.length === 1 ? stall(signal) : "ok";
    });
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await result).toBe("ok");
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
  });

  it("surfaces the actual deadline after a second stall", async () => {
    const result = withReadDeadline(`${ledgerAccounts}?profile=picker`, undefined, stall);
    const refused = expect(result).rejects.toThrow(/timed out after 30 seconds/);
    await vi.advanceTimersByTimeAsync(42_000);
    await refused;
  });

  it("never replays a cancelled or refused read", async () => {
    const caller = new AbortController();
    const read = vi.fn(stall);
    const cancelled = expect(withReadDeadline(bankAccounts, caller.signal, read)).rejects.toMatchObject({
      name: "AbortError",
    });
    caller.abort();
    await cancelled;
    expect(read).toHaveBeenCalledTimes(1);
    const denied = vi.fn(async () => {
      throw new Error("403");
    });
    await expect(withReadDeadline(bankAccounts, undefined, denied)).rejects.toThrow("403");
    expect(denied).toHaveBeenCalledTimes(1);
  });

  it("gives reports a single five-minute attempt", async () => {
    const read = vi.fn(stall);
    const refused = expect(withReadDeadline("/api/reports", undefined, read)).rejects.toThrow(/300 seconds/);
    await vi.advanceTimersByTimeAsync(300_000);
    await refused;
    expect(read).toHaveBeenCalledTimes(1);
  });
});
