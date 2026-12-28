import assert from "node:assert/strict";
import test from "node:test";
import { withReadDeadline } from "../client/src/lib/readDeadline.ts";

function stall(signal) {
  return new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

for (const url of ["/api/ledger-accounts", "/api/bank-accounts", "/api/chat/unread-count"]) {
  test(`${url} recovers from a stalled read with a fresh signal`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const signals = [];
    const result = withReadDeadline(url, undefined, async (signal) => {
      signals.push(signal);
      return signals.length === 1 ? stall(signal) : "ok";
    });
    t.mock.timers.tick(12_000);
    assert.equal(await result, "ok");
    assert.equal(signals.length, 2);
    assert.ok(signals[0].aborted);
    assert.ok(!signals[1].aborted);
  });
}

test("a second stall surfaces the actual deadline", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const result = withReadDeadline("/api/ledger-accounts?profile=picker", undefined, stall);
  t.mock.timers.tick(12_000);
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(30_000);
  await assert.rejects(result, /timed out after 30 seconds/);
});

test("caller cancellation and permissions errors never cause a replay", async () => {
  const caller = new AbortController();
  const read = test.mock.fn(stall);
  const result = withReadDeadline("/api/bank-accounts", caller.signal, read);
  caller.abort();
  await assert.rejects(result, { name: "AbortError" });
  assert.equal(read.mock.callCount(), 1);
  const denied = test.mock.fn(async () => { throw new Error("403"); });
  await assert.rejects(withReadDeadline("/api/bank-accounts", undefined, denied), /403/);
  assert.equal(denied.mock.callCount(), 1);
});

test("reports retain a single five-minute attempt", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const read = t.mock.fn(stall);
  const result = withReadDeadline("/api/reports", undefined, read);
  t.mock.timers.tick(300_000);
  await assert.rejects(result, /300 seconds/);
  assert.equal(read.mock.callCount(), 1);
});

test("a stalled chat badge cancels quietly after retry and can refresh again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const url = "/api/chat/unread-count?companyId=7";
  const read = t.mock.fn(stall);
  const result = withReadDeadline(url, undefined, read);
  t.mock.timers.tick(12_000);
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(30_000);
  await assert.rejects(result, { name: "AbortError" });
  assert.equal(read.mock.callCount(), 2);
  assert.deepEqual(await withReadDeadline(url, undefined, async () => ({ count: 4 })), { count: 4 });
  const denied = new Error("403");
  await assert.rejects(withReadDeadline(url, undefined, async () => Promise.reject(denied)), denied);
});
