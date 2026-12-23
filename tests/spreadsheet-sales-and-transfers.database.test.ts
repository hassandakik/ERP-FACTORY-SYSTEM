/** Credit sales and multi-source stock transfers from a spreadsheet, vouchers for old purchase orders, and a container seen by both companies. */
import { describe, expect, it, vi } from "vitest";
import { connectWhatsApp, withFakeGreenApi } from "./helpers/fakeGreenApi";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { workbookFile, type SheetCell } from "./helpers/workbookFile";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";

const DAY = "2026-05-01";
const erp = (w: FactoryWorld) => w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
const place = (w: FactoryWorld, name: string) =>
  w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, $3) RETURNING id`, [
    w.companyId,
    `${w.tag}${name.slice(0, 1)}`,
    name,
  ]);
const stock = async (w: FactoryWorld, code: string, quantity: string | null, locationId = w.locationId) => {
  const id = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom, selling_price) VALUES ($1, $2, $3, 'PCS', 8) RETURNING id`,
    [w.companyId, `${w.tag}${code}`, code]
  );
  if (quantity !== null)
    await w.q(
      `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, $4::numeric, 4, $4::numeric * 4)`,
      [w.companyId, locationId, id, quantity]
    );
  return id;
};
const upload = async (w: FactoryWorld, url: string, rows: SheetCell[][]) =>
  w.agent.post(url).attach("file", await workbookFile(rows), "rows.xlsx");

describe("credit sales from a spreadsheet", () => {
  const URL = "/api/credit-sales-import";

  it("reads the usable rows and warns about stock before anything is sold", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const parse = (rows: SheetCell[][]) => upload(w, `${URL}/parse`, rows);
      expect((await parse([["Barcode", "Quantity", "Rate"]])).body.message).toBe("Excel file is empty");
      const read = await parse([
        ["Barcode", "Quantity", "Rate"],
        ["A1", 3, 2.5],
        [null, 4, 1],
        ["B1", 0, 1],
        ["C1", "2", "1.10"],
      ]);
      expect(read.status, read.text).toBe(200);
      expect(read.body.items).toEqual([
        expect.objectContaining({ rowNum: 2, barcode: "A1", quantity: 3, rate: 2.5, value: 7.5 }),
        expect.objectContaining({ rowNum: 5, barcode: "C1", quantity: 2, rate: 1.1, value: 2.2 }),
      ]);
      for (const [code, quantity] of [
        ["FEW", "2"],
        ["EVEN", "3"],
        ["NONE", null],
      ] as const)
        await stock(w, code, quantity);
      const check = (locationId: number) =>
        w.agent.post(`${URL}/validate`).send({
          locationId,
          items: ["FEW", "EVEN", "NONE", "LOST"].map((code, index) => ({
            rowNum: index + 2,
            barcode: `${w.tag}${code}`,
            quantity: 3,
            rate: 5,
          })),
        });
      expect((await check(2_147_481_900)).body.errors).toEqual(["Selected location not found"]);
      const checked = await check(w.locationId);
      expect(checked.status, checked.text).toBe(200);
      const warnings = checked.body.validatedItems.map(
        (row: { warning?: string; error?: string }) => row.warning ?? row.error
      );
      expect(warnings.slice(0, 3)).toEqual([
        "Stock will go negative (-1.00 PCS)",
        "Stock will reach zero",
        "No stock at this location, will go negative",
      ]);
      expect(checked.body.errors).toHaveLength(1);
      expect(checked.body.errors[0]).toContain(`${w.tag}LOST`);
    }));

  it("posts the sale once, takes the stock, and sends the invoice and stock list to the shop's group", () =>
    withFakeGreenApi((api) =>
      withFactoryWorld(async (w) => {
        await erp(w);
        await connectWhatsApp(w, 2);
        await w.q(`UPDATE locations SET whatsapp_group_chat_id = '120363000@g.us' WHERE id = $1`, [w.locationId]);
        const item = await stock(w, "BOOT", "10");
        const buyer = await w.one(
          `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer Ltd') RETURNING id`,
          [w.companyId, `${w.tag}CU`]
        );
        const sell = (over: object = {}) =>
          w.agent.post(`${URL}/import`).send({
            locationId: w.locationId,
            saleDate: DAY,
            customerId: buyer,
            items: [{ rowNum: 2, barcode: `${w.tag}BOOT`, quantity: 3, rate: 7.5 }],
            clientRequestId: `${w.tag}-credit`,
            ...over,
          });
        expect((await sell({ customerId: 2_147_481_900, clientRequestId: `${w.tag}-1` })).body.message).toBe(
          "Invalid customer"
        );
        const unknown = await sell({
          items: [{ barcode: "NOPE", quantity: 1, rate: 1 }],
          clientRequestId: `${w.tag}-2`,
        });
        expect(unknown.status).toBeGreaterThanOrEqual(400);
        expect(unknown.body.message).toContain("NOPE");
        expect(api.calls).toEqual([]);
        const sold = await sell();
        expect(sold.status, sold.text).toBe(200);
        expect(sold.body).toMatchObject({ itemsCount: 1, totalSales: "22.50", customerName: "Buyer Ltd" });
        await vi.waitFor(() => expect(api.calls).toHaveLength(2), { timeout: 20_000 });
        expect(api.methods()).toEqual(["sendFileByUpload", "sendFileByUpload"]);
        expect(api.calls[0].body).toContain("Buyer Ltd Invoice Yard");
        expect(api.calls[1].body).toContain("STK");
        const lines = await w.q(
          `SELECT a.code, e.debit_amount, e.credit_amount FROM voucher_entries e JOIN ledger_accounts a ON a.id = e.ledger_account_id WHERE e.voucher_id = $1 ORDER BY e.id`,
          [sold.body.voucher.id]
        );
        expect(lines).toEqual([
          { code: `CUST_${w.tag}CU`, debit_amount: "22.50", credit_amount: "0.00" },
          { code: "SALES_REV", debit_amount: "0.00", credit_amount: "22.50" },
        ]);
        expect(
          await w.q(
            `SELECT total_cost::float AS cost, profit::float AS profit, configured_price::float AS price FROM sales_items WHERE voucher_id = $1`,
            [sold.body.voucher.id]
          )
        ).toEqual([{ cost: 12, profit: 10.5, price: 8 }]);
        expect(await w.q(`SELECT quantity::float AS q FROM inventory WHERE stock_item_id = $1`, [item])).toEqual([
          { q: 7 },
        ]);
      })
    ));
});

describe("stock transfers from several places in one spreadsheet", () => {
  const URL = "/api/stock-transfer-import";

  it("offers templates, reads the rows and explains each row it cannot move", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      for (const name of ["template", "template-multi-source"]) {
        const file = await w.agent.get(`${URL}/${name}`);
        expect(file.status, name).toBe(200);
        expect(file.headers["content-type"]).toContain("spreadsheet");
      }
      const parse = (rows: SheetCell[][]) => upload(w, `${URL}/parse-multi-source`, rows);
      expect((await parse([["Barcode"]])).body.message).toBe("Excel file is empty");
      expect(
        (
          await parse([
            ["Barcode", "Quantity"],
            ["A", 0],
          ])
        ).body.message
      ).toContain("No valid items found");
      const read = await parse([
        ["Source Location", "Barcode", "Quantity"],
        ["Depot", "A", 2],
        ["Depot", null, 2],
      ]);
      expect(read.body.items).toEqual([
        expect.objectContaining({ rowNum: 2, sourceLocation: "Depot", barcode: "A", quantity: 2 }),
      ]);

      const depot = await place(w, "Depot");
      await stock(w, "FULL", "9", depot);
      await stock(w, "FEW", "1", depot);
      await stock(w, "ELSE", "5");
      const rows: [string | undefined, string][] = [
        [undefined, "FULL"],
        ["Moon", "FULL"],
        ["Yard", "FULL"],
        [" depot ", "LOST"],
        ["Depot", "ELSE"],
        ["Depot", "FEW"],
        ["Depot", "FULL"],
      ];
      const check = (destinationLocationId: number) =>
        w.agent.post(`${URL}/validate-multi-source`).send({
          destinationLocationId,
          items: rows.map(([sourceLocation, code], index) => ({
            rowNum: index + 2,
            barcode: `${w.tag}${code}`,
            quantity: 2,
            sourceLocation,
          })),
        });
      expect((await check(2_147_481_900)).body.errors).toEqual(["Destination location not found"]);
      const checked = await check(w.locationId);
      expect(checked.status, checked.text).toBe(200);
      const verdicts = checked.body.validatedItems.map(
        (row: Record<string, unknown>) => row.error ?? row.warning ?? row.currentStock
      );
      expect(verdicts).toEqual([
        "Source location is required",
        "Source location 'Moon' not found",
        "Source and destination cannot be the same",
        `Barcode '${w.tag}LOST' not found in stock items`,
        "No inventory at source location 'Depot', will go negative",
        "Stock will go negative (available: 1.00)",
        9,
      ]);
      expect([checked.body.errors.length, checked.body.warnings.length]).toEqual([4, 2]);
    }));
});

describe("purchase orders without a voucher", () => {
  it("get one purchase voucher each, dated on the container, and none the second time", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const supplier = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Mill', 'a@b.c') RETURNING id`,
        [w.companyId, `${w.tag}S`]
      );
      const container = await w.one(
        `INSERT INTO containers (company_id, container_number, supplier_id, import_date) VALUES ($1, 'BACK1', $2, $3) RETURNING id`,
        [w.companyId, supplier, DAY]
      );
      const po = await w.one(
        `INSERT INTO purchase_orders (company_id, container_id, supplier_id, po_number, items_total, currency, status) VALUES ($1, $2, $3, 'PO-1', 640, 'USD', 'Open') RETURNING id`,
        [w.companyId, container, supplier]
      );
      const run = () => w.agent.post("/api/po-import/backfill").send({});
      const done = await run();
      expect(done.status, done.text).toBe(200);
      expect(
        await w.q(
          `SELECT v.voucher_date::text AS day, v.total_amount, a.code, e.supplier_id, e.debit_amount, e.credit_amount
             FROM purchase_orders p JOIN vouchers v ON v.id = p.voucher_id JOIN voucher_entries e ON e.voucher_id = v.id
             LEFT JOIN ledger_accounts a ON a.id = e.ledger_account_id WHERE p.id = $1 ORDER BY e.id`,
          [po]
        )
      ).toEqual([
        {
          day: DAY,
          total_amount: "640.00",
          code: "PURCHASES",
          supplier_id: null,
          debit_amount: "640.00",
          credit_amount: "0.00",
        },
        {
          day: DAY,
          total_amount: "640.00",
          code: null,
          supplier_id: supplier,
          debit_amount: "0.00",
          credit_amount: "640.00",
        },
      ]);
      expect((await run()).body).toEqual({ message: "No POs need backfilling", count: 0 });
    }));
});

describe("a container sold between two companies", () => {
  it("shows the buyer its own order and receipt, the seller the original order, and strangers nothing", () =>
    withFactoryWorld(async (w) => {
      const trade = await createIntercompanyTradeWorld(w.client);
      const t = await trade.trade("A");
      const join = async (companyId: number) => {
        await w.q(
          `INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Owner') ON CONFLICT DO NOTHING`,
          [w.userId, companyId]
        );
        expect((await w.agent.post("/api/auth/set-company").send({ companyId })).status).toBe(200);
      };
      const detail = () => w.agent.get(`/api/containers/${t.containerId}`);
      expect((await detail()).status).toBe(404);
      await join(trade.destinationCompanyId);
      const waiting = await detail();
      expect(waiting.status, waiting.text).toBe(200);
      expect(waiting.body.container.supplierId).toBe(trade.partnerSupplierId);
      expect(waiting.body.pos.map((po: { id: number }) => po.id)).toEqual([t.destinationPoId]);
      expect(waiting.body.linkedTrade).toMatchObject({ received: null, destinationView: true });
      const yard = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Buyer yard') RETURNING id`,
        [trade.destinationCompanyId, `${w.tag}BY`]
      );
      const receipt = await receiveLinkedTrade(
        {
          tradeId: t.tradeId,
          expectedVersion: 1,
          requestKey: `detail-${w.tag}`,
          postingDate: "2026-06-20",
          locationId: yard,
          inventoryAccountId: await w.one(
            `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'INVENTORY', 'Inventory', 'Asset') RETURNING id`,
            [trade.destinationCompanyId]
          ),
          arrivalEvidence: "Gate pass 4411 signed",
          reason: "Container arrived",
          confirmPhysicalArrival: true,
          confirmNoAdditionalUnpostedCharges: true,
        },
        trade.identity(trade.destinationCompanyId)
      );
      const arrived = (await detail()).body;
      expect(arrived.container).toMatchObject({ status: "OFFLOADED", offloadDate: "2026-06-20" });
      expect(arrived.offloadId).toBe(-receipt.receiptId);
      expect(Number(arrived.linkedTrade.received.landedCost)).toBe(100);
      expect(arrived.linkedTrade.received).toHaveProperty("localChargeTotal");
      await join(trade.sourceCompanyId);
      const seller = (await detail()).body;
      expect(seller.pos.map((po: { id: number }) => po.id)).toEqual([t.sourcePoId]);
      expect(seller.linkedTrade.destinationView).toBe(false);
      expect(seller.linkedTrade.received).not.toHaveProperty("localChargeTotal");
      expect(seller.offloadId).toBeNull();
    }));
});
