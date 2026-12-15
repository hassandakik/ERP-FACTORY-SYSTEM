import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { readPlan, replayEvidence } from "../scripts/db/lib/offloadReplay.mjs";

test("ordinary install has no input and unapproved input fails closed", () => {
  assert.equal(readPlan({}), null);
  assert.throws(() => readPlan({ ERP_OFFLOAD_REPLAY_01: gzipSync("{}").toString("base64") }), /Unapproved/);
});

test("preserves the original image and rejects unverifiable or unbalanced costs", () => {
  const row = [1, 2, 3, 4, 5, 2, "50.00", "52.00", "10", "10", "62", "0"];
  const image = {
    after: { costMemory: "20.0000000", quantity: "3.000", totalValue: "60.00" },
    before: { costMemory: "10.0000000", quantity: "1.000", totalValue: "10.00" },
    companyId: 1,
    existedBefore: true,
    locationId: 4,
    movementId: 5,
    receiptId: 2,
    receivedQuantity: "2.000",
    receivedValue: "50.00",
    stockItemId: 3,
  };
  image.digest = createHash("sha256").update(JSON.stringify(image)).digest("hex");
  const [out] = replayEvidence([image], [row]);
  assert.equal(out.after.costMemory, "20.6666667");
  assert.equal(out.receivedValue, "52.00");
  assert.equal(image.receivedValue, "50.00");
  assert.throws(() => replayEvidence([{ ...image, digest: "" }], [row]), /changed/);
  assert.throws(() => replayEvidence([image], [[...row.slice(0, -1), "1"]]), /unbalanced/);
});
