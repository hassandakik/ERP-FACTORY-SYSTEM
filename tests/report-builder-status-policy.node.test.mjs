import { test } from "node:test";
import assert from "node:assert/strict";
import { receiptProvesDelivery } from "../server/services/reportBuilder/automation-runtime/deliveryStatusPolicy.ts";
const expected = { messageId: "SYNTHETIC-MESSAGE-ID", chatId: "123456789@c.us", filename: "report-2026-11-24.xlsx" };
const message = {
  type: "outgoing",
  typeMessage: "documentMessage",
  idMessage: expected.messageId,
  chatId: expected.chatId,
  fileName: expected.filename,
  statusMessage: "delivered",
  sendByApi: true,
  isDeleted: false,
  isEdited: false,
};
test("accepts matching delivered and read document receipts", () => {
  assert.equal(receiptProvesDelivery(message, expected), true);
  assert.equal(receiptProvesDelivery({ ...message, statusMessage: "read" }, expected), true);
});
test("does not call acceptance or sent status delivered", () => {
  for (const statusMessage of ["accepted", "sent", "pending", "failed", "unknown", null])
    assert.equal(receiptProvesDelivery({ ...message, statusMessage }, expected), false);
});
test("rejects wrong message recipient document and direction", () => {
  for (const patch of [
    { idMessage: "OTHER" },
    { chatId: "987654321@c.us" },
    { fileName: "other.xlsx" },
    { type: "incoming" },
    { typeMessage: "textMessage" },
    { sendByApi: false },
    { isDeleted: true },
    { isEdited: true },
  ])
    assert.equal(receiptProvesDelivery({ ...message, ...patch }, expected), false);
});
test("rejects malformed or absent evidence", () => {
  for (const value of [null, undefined, "delivered", [], {}, { statusMessage: "delivered" }])
    assert.equal(receiptProvesDelivery(value, expected), false);
});
