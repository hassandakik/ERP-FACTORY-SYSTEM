/**
 * correctLinkedReceipt refuses before it touches anything: malformed input is
 * rejected with 422 IC_RECEIPT_CORRECTION_INPUT, the sending company may not
 * correct the receiving company's offload.
 */
import { describe, expect, it } from "vitest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import {
  correctLinkedReceipt,
  type CorrectLinkedReceiptInput,
} from "../server/services/intercompany/correctLinkedReceipt";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";

const valid: CorrectLinkedReceiptInput = {
  tradeId: 1,
  expectedVersion: 2,
  receiptId: 3,
  requestKey: "correct-receipt-0001",
  action: "reverse",
  postingDate: "2026-06-21",
  reason: "Wrong container received",
  confirmedLocalChargeCorrection: false,
};
const actor = { initiatingCompanyId: 1, actorUserId: "user", actorRole: "Owner" };
const unknownAction: string = "delete";

describe("correctLinkedReceipt input", () => {
  it.each<[string, Partial<CorrectLinkedReceiptInput>]>([
    ["a zero trade", { tradeId: 0 }],
    ["a fractional version", { expectedVersion: 1.5 }],
    ["a negative receipt", { receiptId: -1 }],
    ["an impossible date", { postingDate: "2026-02-30" }],
    ["a short reason", { reason: "  x " }],
    ["a long reason", { reason: "x".repeat(1001) }],
    ["long charge evidence", { localChargeEvidence: "x".repeat(2001) }],
    ["an unknown action", { action: unknownAction as CorrectLinkedReceiptInput["action"] }],
    ["a replace without a replacement", { action: "replace" }],
    ["a reverse with a replacement", { replacement: {} as CorrectLinkedReceiptInput["replacement"] }],
  ])("rejects %s", async (_name, change) => {
    await expect(correctLinkedReceipt({ ...valid, ...change }, actor)).rejects.toMatchObject({
      code: "IC_RECEIPT_CORRECTION_INPUT",
      status: 422,
    });
  });

  it("rejects a malformed request key", async () => {
    await expect(correctLinkedReceipt({ ...valid, requestKey: "bad key" }, actor)).rejects.toMatchObject({
      code: "IC_EDIT_KEY",
    });
  });
});

describe("correctLinkedReceipt on a received trade", () => {
  it("is refused to the sending company", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client);
      const t = await w.trade("A");
      const locationId = await w.one(
        `INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Receipt Yard') RETURNING id`,
        [w.destinationCompanyId, w.tag + "Y"]
      );
      const inventoryAccountId = await w.one(
        `INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id`,
        [w.destinationCompanyId]
      );
      const receipt = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "correct-guard-receipt-" + w.tag,
          postingDate: "2026-06-20",
          locationId,
          inventoryAccountId,
          arrivalEvidence: "Gate pass 4411 signed",
          reason: "Container arrived",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        w.identity(w.destinationCompanyId)
      );
      const input = {
        ...valid,
        tradeId: t.tradeId,
        expectedVersion: 2,
        receiptId: receipt.receiptId,
        requestKey: "correct-guard-" + w.tag,
      };
      await expect(correctLinkedReceipt(input, w.identity(w.sourceCompanyId))).rejects.toMatchObject({
        code: "IC_RECEIPT_CORRECTION_SCOPE",
        status: 403,
      });
    }));
});
