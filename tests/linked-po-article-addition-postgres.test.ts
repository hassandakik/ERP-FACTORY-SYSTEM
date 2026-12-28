import { expect, it } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { appendLinkedTradeArticle } from "../server/services/intercompany/appendLinkedTradeArticle";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";

it(
  "adds matching articles to both existing POs once, records revision provenance, and receives the total",
  () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, {
        landed: "100.00",
        quantity: 4,
        separateSourceStock: true,
      });
      const t = await w.trade();
      await t.audit({ technicalProfitNetting: true });
      const item = async (companyId: number) =>
        w.one("INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Body sweater','BL') RETURNING id", [
          companyId,
          "EXTRA-" + w.tag,
        ]);
      const sourceId = await item(w.sourceCompanyId);
      const destinationId = await item(w.destinationCompanyId);
      const identity = w.identity(w.destinationCompanyId);
      const input = {
        tradeId: t.tradeId,
        expectedVersion: 1,
        requestKey: "add-article-" + w.tag,
        postingDate: "2026-12-10",
        reason: "Corrected supplier invoice",
        addition: {
          stockItemId: destinationId,
          quantity: "1",
          rate: "55",
          documentCharges: "5.40",
          documentReference: "INV-corrected",
          confirmedSupplierCorrection: true as const,
        },
        lines: [{ lineLinkId: t.lineLinkId, itemName: "Bales", quantity: "4", rate: "25" }],
      };
      const locationId = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Depot') RETURNING id", [
        w.destinationCompanyId,
        w.tag,
      ]);
      const inventoryAccountId = await w.one(
        "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",
        [w.destinationCompanyId]
      );
      const receive = {
        tradeId: t.tradeId,
        expectedVersion: 1,
        requestKey: "first-receipt-" + w.tag,
        postingDate: input.postingDate,
        locationId,
        inventoryAccountId,
        allowStockVariance: true,
        arrivalEvidence: "Verified arrival",
        reason: "Receive original purchase",
        confirmPhysicalArrival: true as const,
        confirmNoAdditionalUnpostedCharges: true as const,
      };
      const firstReceipt = await receiveLinkedTrade(receive, identity);
      await expect(appendLinkedTradeArticle(input, identity)).rejects.toThrow(/Offloaded/);
      const password = "test-link-addition";
      const [{ username }] = await w.q<{ username: string }>(
        "UPDATE users SET password=$1 WHERE id=$2 RETURNING username",
        [await bcrypt.hash(password, 4), w.userId]
      );
      const browser = request.agent(await rolledBackApp());
      expect(
        (await browser.post("/api/auth/login").set("X-Forwarded-For", "10.77.29.98").send({ username, password }))
          .status
      ).toBe(200);
      expect((await browser.post("/api/auth/set-company").send({ companyId: w.destinationCompanyId })).status).toBe(
        200
      );
      const reversed = await browser.post(`/api/offloads/-${firstReceipt.receiptId}/toggle-optional`).send({
        clientRequestId: "reverse-" + w.tag,
        linkedReceipt: {
          action: "reverse",
          expectedVersion: 1,
          expectedPostingDate: input.postingDate,
          confirmedErroneousCharges: true,
          reason: "Correct supplier invoice",
        },
      });
      expect(reversed.status, reversed.text).toBe(200);
      await expect(
        appendLinkedTradeArticle({ ...input, addition: { ...input.addition, stockItemId: sourceId } }, identity)
      ).rejects.toThrow();
      const result = await appendLinkedTradeArticle(input, identity);
      expect(result).toMatchObject({ landedCost: "160.40", version: 2, replayed: false });
      expect(await appendLinkedTradeArticle(input, identity)).toMatchObject({ replayed: true });
      await expect(
        appendLinkedTradeArticle({ ...input, addition: { ...input.addition, rate: "56" } }, identity)
      ).rejects.toThrow();
      await client.query("SET CONSTRAINTS ic_article_addition_pair_commit IMMEDIATE");
      await client.query("SET CONSTRAINTS ic_article_addition_pair_commit DEFERRED");
      const rows = await w.q(
        "SELECT l.original_excel_row,l.added_revision_id::int,s.stock_item_id src,d.stock_item_id dst,s.quantity::text,s.line_total::text FROM intercompany_trade_line_links l JOIN po_line_items s ON s.id=l.source_line_id JOIN po_line_items d ON d.id=l.destination_line_id WHERE l.trade_id=$1 ORDER BY l.id",
        [t.tradeId]
      );
      expect(rows).toHaveLength(2);
      expect(rows[1]).toMatchObject({
        original_excel_row: null,
        added_revision_id: result.revisionId,
        src: sourceId,
        dst: destinationId,
        quantity: "1.000",
        line_total: "55.00",
      });
      expect(
        await w.q("SELECT items_total::text,document_charges::text FROM purchase_orders WHERE id IN ($1,$2)", [
          t.sourcePoId,
          t.destinationPoId,
        ])
      ).toEqual([
        { items_total: "155.00", document_charges: "5.40" },
        { items_total: "155.00", document_charges: "5.40" },
      ]);
      const receipt = await receiveLinkedTrade(
        { ...receive, expectedVersion: result.version, requestKey: "receipt-" + w.tag },
        identity
      );
      expect(receipt.landedCost).toBe("160.40");
      expect(
        await w.q(
          "SELECT sum(quantity)::text quantity,sum(total_value)::text value FROM inventory WHERE location_id=$1",
          [locationId]
        )
      ).toEqual([{ quantity: "5.000", value: "160.40" }]);
    }),
  60_000
);
