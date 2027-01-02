import test from "node:test";
import assert from "node:assert/strict";
import relay, { directoryRecords, normalizeAttendance } from "./cloudflare-worker.mjs";

test("only ID and name cross the relay; PIN zeroes survive", () => {
  assert.deepEqual(directoryRecords("USER PIN=0007\tName=Ali Test\tPasswd=1234\tCard=123\tPri=0\r\n", "OPERLOG"), [
    { deviceUserId: "0007", name: "Ali Test" },
  ]);
  assert.throws(() => directoryRecords("FP PIN=0007\tName=Ali\tTMP=secret", "OPERLOG"));
  assert.throws(() => directoryRecords("USER PIN=0007\tName=Ali\tTMP=secret", "OPERLOG"));
  assert.throws(() => directoryRecords("USER PIN=0007\tName=Ali\nUSER PIN=0007\tName=Bob", "OPERLOG"));
});
test("preserves existing extended attendance handling", () => {
  assert.equal(
    normalizeAttendance("9999\t2027-01-02 09:41:19\t0\t1\t0\t0\t0\t0\t0\t0\t0"),
    "9999\t2027-01-02 09:41:19\t0\t1\t0\t0\t0"
  );
});
test("relay sends directory only after authenticated private path; ACK requires ERP persistence", async () => {
  const env = { DEVICE_PATH_TOKEN: "test-path", ERP_DEVICE_CREDENTIAL: "a".repeat(64) };
  const original = globalThis.fetch;
  const sent = [];
  try {
    globalThis.fetch = async (url, init) => {
      sent.push([url, init]);
      return new Response("OK: 1");
    };
    const post = (path) =>
      new Request("https://example.invalid/" + path + "/iclock/cdata?SN=UQV6261601614&table=OPERLOG", {
        method: "POST",
        body: "USER PIN=0007\tName=Ali\tPasswd=1234",
      });
    assert.equal((await relay.fetch(post("wrong"), env)).status, 404);
    assert.equal(sent.length, 0);
    assert.equal((await relay.fetch(post("test-path"), env)).status, 200);
    assert.equal(sent[0][0].searchParams.get("table"), "USERDIRECTORY");
    assert.deepEqual(JSON.parse(sent[0][1].body), [{ deviceUserId: "0007", name: "Ali" }]);
    globalThis.fetch = async () => new Response("OK: 0");
    assert.equal((await relay.fetch(post("test-path"), env)).status, 502);
  } finally {
    globalThis.fetch = original;
  }
});
