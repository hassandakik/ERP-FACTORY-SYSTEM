import { expect, it } from "vitest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { returnLinkedReceiptPart } from "../server/services/intercompany/linkedReceiptPartialReturn";
import { previewPartialReturnReceiptAmendment } from "../server/services/intercompany/previewPartialReturnReceiptAmendment";
import { db } from "../server/db";
import { adjustInventory } from "../server/inventoryHelper";

it(
  "reads a posted return, refuses insufficient memberships, never changes stock or vouchers",
  () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, {
        landed: "100.00",
        quantity: 4,
        separateSourceStock: true,
      });
      const t = await w.trade();
      await t.audit({ technicalProfitNetting: true });
      const actor = w.identity(w.destinationCompanyId);
      const day = "2026-12-10";
      const locationId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Depot') RETURNING id", [
        w.destinationCompanyId,
        w.tag,
      ]);
      const accountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [w.destinationCompanyId]
      );
      const receipt = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "review-receipt-" + w.tag,
          postingDate: day,
          locationId,
          inventoryAccountId: accountId,
          allowStockVariance: true,
          arrivalEvidence: "Verified arrival",
          reason: "Receive invoice for replay review",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        actor
      );
      await db.transaction((tx) => adjustInventory(tx, locationId, w.stockItemId, -1, w.destinationCompanyId));
      const [{ id: receiptItemId }] = await w.q<{ id: number }>(
        "SELECT id FROM intercompany_destination_receipt_items WHERE receipt_id=$1",
        [receipt.receiptId]
      );
      const result = await returnLinkedReceiptPart(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "review-return-" + w.tag,
          postingDate: day,
          reason: "Return one bale and review historical correction",
          partialReturn: {
            receiptId: receipt.receiptId,
            documentCharges: "0.00",
            documentReference: "RETURN-REPLAY-1",
            confirmed: true,
            rows: [{ receiptItemId: Number(receiptItemId), quantity: "1", reference: "REF123" }],
          },
        },
        actor
      );
      await client.query("SET CONSTRAINTS ic_partial_return_commit IMMEDIATE");
      const before = await w.q("SELECT * FROM inventory WHERE location_id=$1", [locationId]);
      const journals = await w.q("SELECT * FROM vouchers WHERE id=ANY($1::int[]) ORDER BY id", [result.voucherIds]);
      const input = { tradeId: t.tradeId, receiptId: receipt.receiptId, expectedVersion: result.version };
      const preview = await previewPartialReturnReceiptAmendment(input, actor);
      expect(preview.status).toBe("evidence-only");
      expect(preview.applyAvailable).toBe(false);
      expect(preview.partial.voucherIds).toEqual(result.voucherIds);
      expect(preview.plan.landedAfter).toBe("75.00");
      expect(preview.stock).toHaveLength(1);
      expect(preview.financial.revision.rows).toHaveLength(1);
      expect(preview.financial.ledger.map((row) => row.voucherId)).toEqual(expect.arrayContaining(result.voucherIds));
      await expect(
        previewPartialReturnReceiptAmendment(input, w.identity(w.destinationCompanyId, "Admin"))
      ).rejects.toMatchObject({ status: 403 });
      const oneCompany = await w.otherUser([[w.destinationCompanyId, "Owner"]]);
      await expect(
        previewPartialReturnReceiptAmendment(input, w.identity(w.destinationCompanyId, "Owner", oneCompany))
      ).rejects.toMatchObject({ status: 403 });
      await expect(previewPartialReturnReceiptAmendment({ ...input, expectedVersion: 1 }, actor)).rejects.toMatchObject(
        { status: 409 }
      );
      expect(await w.q("SELECT * FROM inventory WHERE location_id=$1", [locationId])).toEqual(before);
      expect(await w.q("SELECT * FROM vouchers WHERE id=ANY($1::int[]) ORDER BY id", [result.voucherIds])).toEqual(
        journals
      );
    }),
  60000
);
