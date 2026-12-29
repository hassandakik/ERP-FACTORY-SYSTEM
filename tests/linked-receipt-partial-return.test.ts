import { expect, it } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { appendLinkedTradeArticle } from "../server/services/intercompany/appendLinkedTradeArticle";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";
import { db } from "../server/db";
import { adjustInventory } from "../server/inventoryHelper";
import { readPostedStockMovements } from "../server/services/inventory-movement/readPostedStockMovements";

it(
  "returns only available stock after a subsequent issue, preserves receipt and original PO records, and credits both companies once",
  () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, {
        landed: "100.00",
        quantity: 4,
        separateSourceStock: true,
      });
      const t = await w.trade();
      await t.audit({ technicalProfitNetting: true });
      const insertArticle = (companyId: number) =>
        w.one("INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Second article','BL') RETURNING id", [
          companyId,
          "RETURN-" + w.tag,
        ]);
      await insertArticle(w.sourceCompanyId);
      const other = await insertArticle(w.destinationCompanyId);
      const actor = w.identity(w.destinationCompanyId);
      const day = "2026-12-10";
      const addition = await appendLinkedTradeArticle(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: "return-fixture-add-" + w.tag,
          postingDate: day,
          reason: "Corrected supplier invoice",
          addition: {
            stockItemId: other,
            quantity: "1",
            rate: "55",
            documentCharges: "5.40",
            documentReference: "INV-corrected",
            confirmedSupplierCorrection: true,
          },
          lines: [{ lineLinkId: t.lineLinkId, itemName: "Bales", quantity: "4", rate: "25" }],
        },
        actor
      );
      const locationId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Depot') RETURNING id", [
        w.destinationCompanyId,
        w.tag,
      ]);
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [w.destinationCompanyId]
      );
      const receipt = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: addition.version,
          requestKey: "return-fixture-receipt-" + w.tag,
          postingDate: day,
          locationId,
          inventoryAccountId,
          allowStockVariance: true,
          arrivalEvidence: "Verified arrival",
          reason: "Receive corrected invoice",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        actor
      );
      // A subsequent stock issue invalidates the pristine reversal path. The partial return must not undo it.
      await db.transaction((tx) => adjustInventory(tx, locationId, w.stockItemId, -1, w.destinationCompanyId));
      const original = await w.q(
        "SELECT * FROM intercompany_destination_receipt_items WHERE receipt_id=$1 ORDER BY id",
        [receipt.receiptId]
      );
      const positions = await w.q<{ id: number; stock_item_id: number }>(
        "SELECT id,stock_item_id FROM intercompany_destination_receipt_items WHERE receipt_id=$1 ORDER BY id",
        [receipt.receiptId]
      );
      const password = "isolated-partial-return";
      const [{ username }] = await w.q<{ username: string }>(
        "UPDATE users SET password=$1 WHERE id=$2 RETURNING username",
        [await bcrypt.hash(password, 4), w.userId]
      );
      const browser = request.agent(await rolledBackApp());
      expect(
        (await browser.post("/api/auth/login").set("X-Forwarded-For", "10.77.29.99").send({ username, password }))
          .status
      ).toBe(200);
      expect((await browser.post("/api/auth/set-company").send({ companyId: w.destinationCompanyId })).status).toBe(
        200
      );
      const input = {
        expectedVersion: addition.version,
        requestKey: "partial-return-" + w.tag,
        postingDate: day,
        reason: "Return received goods and correct invoice charges",
        partialReturn: {
          receiptId: receipt.receiptId,
          documentCharges: "3.40",
          documentReference: "RETURN-INV-001",
          confirmed: true,
          rows: positions.map((position, i) => ({
            receiptItemId: Number(position.id),
            quantity: "1",
            reference: "REF" + (100 + i),
          })),
        },
      };
      const path = `/api/intercompany-container-trading/linked-trades/${t.tradeId}`;
      const invalid = await browser.patch(path).send({
        ...input,
        partialReturn: {
          ...input.partialReturn,
          rows: [{ receiptItemId: Number(positions[0].id), quantity: "4", reference: "REF100,REF101,REF102,REF103" }],
        },
      });
      expect(invalid.status).toBeGreaterThanOrEqual(400);
      expect(
        await w.q("SELECT quantity::text FROM inventory WHERE location_id=$1 ORDER BY stock_item_id", [locationId])
      ).toEqual([{ quantity: "3.000" }, { quantity: "1.000" }]);
      expect(
        (
          await w.q("SELECT id FROM intercompany_trade_revisions WHERE trade_id=$1 AND kind='partial_return'", [
            t.tradeId,
          ])
        ).length
      ).toBe(0);
      const result = await browser.patch(path).send(input);
      expect(result.status, result.text).toBe(200);
      expect(result.body).toMatchObject({ landedCost: "78.40", replayed: false });
      await client.query("SET CONSTRAINTS ic_partial_return_commit IMMEDIATE");
      await client.query("SET CONSTRAINTS ic_partial_return_commit DEFERRED");
      expect((await browser.patch(path).send(input)).body).toMatchObject({ replayed: true });
      const stale = await browser.patch(path).send({ ...input, requestKey: "second-return-" + w.tag });
      expect(stale.status).toBeGreaterThanOrEqual(400);
      expect(
        await w.q("SELECT * FROM intercompany_destination_receipt_items WHERE receipt_id=$1 ORDER BY id", [
          receipt.receiptId,
        ])
      ).toEqual(original);
      expect(
        await w.q("SELECT quantity::text FROM inventory WHERE location_id=$1 ORDER BY stock_item_id", [locationId])
      ).toEqual([{ quantity: "2.000" }, { quantity: "0.000" }]);
      expect(
        await w.q("SELECT confirmed_landed_cost::text FROM intercompany_import_batch_containers WHERE trade_id=$1", [
          t.tradeId,
        ])
      ).toEqual([{ confirmed_landed_cost: "78.40" }]);
      expect(
        await w.q(
          "SELECT items_total::text,document_charges::text FROM purchase_orders WHERE id IN ($1,$2) ORDER BY id",
          [t.sourcePoId, t.destinationPoId]
        )
      ).toEqual([
        { items_total: "155.00", document_charges: "5.40" },
        { items_total: "155.00", document_charges: "5.40" },
      ]);
      expect(
        await w.q(
          "SELECT sum(debit_amount-credit_amount)::text AS imbalance FROM voucher_entries WHERE voucher_id=ANY($1::int[]) GROUP BY voucher_id ORDER BY voucher_id",
          [result.body.voucherIds]
        )
      ).toEqual([{ imbalance: "0.00" }, { imbalance: "0.00" }]);
      expect(
        await readPostedStockMovements({
          companyId: w.destinationCompanyId,
          stockItemId: other,
          locationId,
          fromDate: day,
          toDate: day,
          toDateExclusive: false,
        })
      ).toEqual(
        expect.arrayContaining([expect.objectContaining({ outwardQty: 1, vchType: "linked-receipt-partial-return" })])
      );
    }),
  60_000
);
