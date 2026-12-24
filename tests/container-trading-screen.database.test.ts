/** The Properties container trading screen: company pair setup, workbook checks, import and the review lists. */
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { createWorkbook, jsonToSheet, writeWorkbook } from "../server/excelHelper";
import { signInOwner } from "./helpers/committedHistoricalTrade";
import { seedHistoricalOtw } from "./helpers/historicalOtwRehearsal/context";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const API = "/api/intercompany-container-trading";

async function tradingScreen(client: PoolClient) {
  const w = await createIntercompanyTradeWorld(client);
  const seed = await seedHistoricalOtw(w, "periodic-supplier");
  const { agent, switchTo } = await signInOwner(w, seed.properties);
  const get = (path: string, query: object = {}) => agent.get(`${API}/${path}`).query(query);
  const mapping = {
    destinationCompanyId: seed.erp,
    ...w.accounts,
    destinationSupplierId: w.partnerSupplierId,
  };
  return { w, seed, agent, switchTo, get, mapping };
}

async function workbook(rows: Record<string, unknown>[]) {
  const book = createWorkbook();
  jsonToSheet(book, rows, "PO");
  return writeWorkbook(book);
}

describe("pairing Properties with an ERP company", () => {
  it("saves a new pair once and refuses unsuitable accounts, partners and pairs already traded on", async () => {
    await withRolledBackPool(async (client) => {
      const { w, seed, agent, get, mapping } = await tradingScreen(client);
      await w.q("DELETE FROM intercompany_relationship_policies WHERE id=$1", [w.relationshipId]);
      const save = async (over: object = {}) => {
        const res = await agent.post(`${API}/relationships`).send({ ...mapping, ...over });
        return { status: res.status, text: `${res.status} ${res.body.message}`, body: res.body };
      };
      expect((await save({ sourceCostAccountId: mapping.sourcePurchaseAccountId })).text).toBe(
        "400 Purchases and COGS must be distinct ledger accounts"
      );
      expect((await save({ destinationCompanyId: seed.properties })).text).toBe(
        "400 Destination company is not authorized"
      );
      expect((await save({ destinationSupplierId: seed.external })).status).toBe(400);
      const saved = await save();
      expect(saved.body).toEqual({
        relationshipId: expect.any(Number),
        destinationCompanyId: seed.erp,
        tradeEnabled: true,
      });
      expect(saved.status).toBe(201);
      const again = await save();
      expect(again.body.relationshipId).toBe(saved.body.relationshipId);
      const events = await w.q(
        "SELECT event_type AS type FROM intercompany_audit_events WHERE relationship_id=$1 ORDER BY id",
        [saved.body.relationshipId]
      );
      expect(events).toHaveLength(2);
      expect(JSON.stringify((await get("setup")).body)).toContain(`"id":${saved.body.relationshipId}`);
    });
  });
});

describe("reviewing what the ERP company still holds", () => {
  it("lists its purchase orders and supplier balances and keeps other companies out", async () => {
    await withRolledBackPool(async (client) => {
      const { w, seed, get } = await tradingScreen(client);
      const twin = await w.supplier(seed.properties, "TWIN", " verified  otw CREDITOR");
      const orders = await get("existing-po-review", { destinationCompanyId: seed.erp });
      expect(orders.body).toMatchObject({
        nextAfterId: null,
        rows: [
          {
            poId: seed.poId,
            baseCost: "100.00",
            supplierName: "Verified OTW creditor",
            reviewCategory: "unreceived-review",
            transferScope: "otw-review",
            usesPropertiesSupplier: false,
          },
        ],
      });
      expect((await get("existing-po-review", { afterId: seed.poId })).body.rows).toEqual([]);
      const foreign = await get("existing-po-review", { destinationCompanyId: seed.properties });
      expect(`${foreign.status} ${foreign.body.message}`).toBe(
        "403 The requested ERP company is not authorized for Properties trading"
      );
      const review = await get("supplier-parent-review", { erpCompanyId: seed.erp });
      expect(review.status, review.text).toBe(200);
      const creditor = review.body.rows.find((row: { id: number }) => row.id === seed.external);
      expect(creditor).toMatchObject({
        debit: "70.00",
        credit: "100.00",
        balance: "-30.00",
        matches: [{ id: twin, reason: "name-candidate" }],
      });
      expect((await get("supplier-parent-review", { erpCompanyId: seed.properties })).status).toBe(403);
      const none = await get("trades");
      expect(none.body).toEqual({ trades: [] });
    });
  });
});

describe("importing a workbook", () => {
  it("checks stock per container, then posts the linked purchase in both companies", async () => {
    await withRolledBackPool(async (client) => {
      const { w, seed, agent, get } = await tradingScreen(client);
      await w.one("INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Bales','kg') RETURNING id", [
        seed.properties,
        `SI-${w.tag}`,
      ]);
      const number = `${w.tag}XL`;
      const row = (barcode: string, name: string, quantity: number) => ({
        "PO Number": `${w.tag}-PO9`,
        "Container Number": number,
        "Supplier Code": `EXT-${w.tag}`,
        "Item Barcode": barcode,
        "Item Name": name,
        Quantity: quantity,
        Rate: 25,
      });
      const good = await workbook([row(`SI-${w.tag}`, "Bales", 4)]);
      const send = (path: string, file: Buffer | null, fields: Record<string, string> = {}, name = "po.xlsx") => {
        const call = agent.post(`${API}/${path}`).field(fields);
        return file ? call.attach("file", file, name) : call;
      };
      const refusal = async (...args: Parameters<typeof send>) => {
        const res = await send(...args);
        return `${res.status} ${res.body.message}`;
      };
      const preview = await send("preview", good);
      expect(preview.body).toMatchObject({ rowCount: 1, containers: [{ containerNumber: number }] });
      expect(await refusal("preview", good, {}, "po.csv")).toMatch(/^4/);

      const destination = [{ containerNumber: number, destinationCompanyId: seed.erp }];
      const selections = JSON.stringify(destination);
      const checked = await send("stock-preview", good, { selections });
      expect(checked.status, checked.text).toBe(200);
      expect(checked.body).toMatchObject({
        verifiedRows: 1,
        createdItemCount: 0,
        rows: [{ containerNumber: number, action: "reuse", destinationStockItemId: w.stockItemId }],
      });
      expect(await refusal("stock-preview", null, { selections })).toBe("400 Select the original Excel workbook");
      expect(await refusal("stock-preview", good, { selections: "{" })).toBe(
        "400 Invalid stock preview destination selections"
      );
      expect(
        await refusal("stock-preview", good, { selections: JSON.stringify([...destination, ...destination]) })
      ).toBe("400 Verify one destination for every container");
      const foreign = JSON.stringify([{ containerNumber: number, destinationCompanyId: seed.properties }]);
      expect(await refusal("stock-preview", good, { selections: foreign })).toBe(
        "400 Duplicate or unauthorized destination selection"
      );
      const other = JSON.stringify([{ containerNumber: "OTHER", destinationCompanyId: seed.erp }]);
      expect(await refusal("stock-preview", good, { selections: other })).toBe(
        `400 Missing destination company for container ${number}`
      );
      expect(await refusal("stock-preview", good, { selections, externalSupplierId: String(seed.external) })).toBe(
        "400 Select an active supplier in Properties"
      );

      const fields = {
        externalSupplierId: String(w.externalSupplierId),
        importDate: "2026-06-10",
        selections: JSON.stringify([
          {
            containerNumber: number,
            relationshipId: w.relationshipId,
            chargesConfirmed: true,
            chargeEvidenceReference: "INV-9",
          },
        ]),
      };
      expect(await refusal("import", good, { ...fields, selections: "[" })).toBe(
        "400 Invalid container destination selections"
      );
      const imported = await send("import", good, fields);
      expect(imported.status, imported.text).toBe(201);
      const trades = await get("trades");
      expect(trades.body.trades).toMatchObject([
        { containerNumber: number, destinationCompanyId: seed.erp, status: "active", confirmedLandedCost: "100.00" },
      ]);
      const owed = async (supplier: number) =>
        (
          await w.q<{ balance: number }>(
            `SELECT SUM(e.debit_amount-e.credit_amount)::float8 AS balance FROM voucher_entries e
               JOIN vouchers v ON v.id=e.voucher_id WHERE e.supplier_id=$1 AND v.voucher_date='2026-06-10'`,
            [supplier]
          )
        )[0].balance;
      expect(await owed(w.externalSupplierId)).toBe(-100);
      expect(await owed(w.partnerSupplierId)).toBe(-100);
      const linked = await get("existing-po-review");
      expect(linked.body.rows).toMatchObject([
        { poId: seed.poId },
        { containerNumber: number, reviewCategory: "already-linked", usesPropertiesSupplier: true },
      ]);
    });
  });
});
