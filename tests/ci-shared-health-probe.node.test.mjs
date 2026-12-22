import assert from "node:assert/strict";
import test from "node:test";
import { createSharedProbe } from "../server/health/sharedProbe.mjs";

function clockedProbe(results) {
  const state = { calls: 0, time: 0, release: [] };
  const probe = () => {
    state.calls += 1;
    const result = results[Math.min(state.calls, results.length) - 1];
    return new Promise((resolve) => state.release.push(() => resolve(result)));
  };
  const shared = createSharedProbe(probe, { okTtlMs: 10_000, failedTtlMs: 2_000, now: () => state.time });
  return { state, shared };
}

test("concurrent readiness checks share one database probe", async () => {
  const { state, shared } = clockedProbe([{ ok: true }]);
  const pending = [shared(), shared(), shared()];
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.calls, 1);
  state.release[0]();
  assert.deepEqual(await Promise.all(pending), [{ ok: true }, { ok: true }, { ok: true }]);
});

test("a healthy result is reused for ten seconds, then probed again", async () => {
  const { state, shared } = clockedProbe([{ ok: true }]);
  const first = shared();
  await new Promise((resolve) => setImmediate(resolve));
  state.release[0]();
  await first;
  state.time = 9_999;
  assert.deepEqual(await shared(), { ok: true });
  assert.equal(state.calls, 1);
  state.time = 10_000;
  const next = shared();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(state.calls, 2);
  state.release[1]();
  await next;
});

test("a failed result is reused for two seconds only, so recovery is seen quickly", async () => {
  const { state, shared } = clockedProbe([{ ok: false, reason: "down" }, { ok: true }]);
  const first = shared();
  await new Promise((resolve) => setImmediate(resolve));
  state.release[0]();
  assert.deepEqual(await first, { ok: false, reason: "down" });
  state.time = 1_999;
  assert.deepEqual(await shared(), { ok: false, reason: "down" });
  assert.equal(state.calls, 1);
  state.time = 2_000;
  const recovered = shared();
  await new Promise((resolve) => setImmediate(resolve));
  state.release[1]();
  assert.deepEqual(await recovered, { ok: true });
  assert.equal(state.calls, 2);
});

test("a probe that throws is not cached and does not block the next check", async () => {
  let calls = 0;
  const shared = createSharedProbe(async () => {
    calls += 1;
    if (calls === 1) throw new Error("boom");
    return { ok: true };
  });
  await assert.rejects(shared(), /boom/);
  assert.deepEqual(await shared(), { ok: true });
});
