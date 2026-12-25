/** Payroll, supplier, rental and shop transfer records: what a figure is taken from, and what is refused when the evidence is missing. */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID } from "./helpers/routeReplies";

describe("a transfer between shops", () => {
  it("needs two shops, its own key and complete evidence before it is received", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
        const operation = (operation_type: string, key: string, metadata: object = {}) =>
          insert("retail_stock_operations", {
            company_id: w.companyId,
            operation_type,
            idempotency_key: key,
            created_by: w.userId,
            metadata: JSON.stringify(metadata),
          });
        const product = await insert("retail_products", { company_id: w.companyId, code: "P1", name: "Shirt" });
        const variant = await insert("retail_product_variants", {
          company_id: w.companyId,
          product_id: product,
          size: "M",
          barcode: `${w.tag}1`,
        });
        await operation("adjustment", `${w.tag}-used`);
        const open = await operation("transfer_dispatch", `${w.tag}-open`, {
          status: "otw",
          variantId: variant,
          fromLocationId: w.locationId,
          toLocationId: shop,
        });
        const send = (toLocationId: number, idempotencyKey: string) => ({
          idempotencyKey,
          variantId: variant,
          fromLocationId: w.locationId,
          toLocationId,
          quantity: 1,
        });
        const at = "/api/pos/retail/transfers";
        await expectReplies(w, [
          ["post", `${at}/dispatch`, send(w.locationId, `${w.tag}-same`), 400, "Choose different locations"],
          [
            "post",
            `${at}/dispatch`,
            send(shop, `${w.tag}-used`),
            400,
            "This operation key belongs to another stock transaction",
          ],
          [
            "post",
            `${at}/${open}/receive`,
            { idempotencyKey: `${w.tag}-rec` },
            400,
            "Transfer has incomplete dispatch evidence",
          ],
        ]);
        expect(await w.q("SELECT id FROM retail_stock_movements WHERE company_id = $1", [w.companyId])).toEqual([]);
      },
      { companyType: "retail" }
    ));
});

describe("worker advances", () => {
  async function advances(w: FactoryWorld, count: number) {
    const insert = rowInserter(w.one);
    const worker = await insert("factory_workers", { company_id: w.companyId, full_name: "Worker One" });
    const add = () =>
      insert("factory_worker_advances", {
        company_id: w.companyId,
        worker_id: worker,
        advance_date: "2026-05-04",
        amount: "10",
        remaining_balance: "10",
      });
    const ids: number[] = [];
    for (let n = 0; n < count; n += 1) ids.push(await add());
    return { worker, ids, add };
  }

  it("moved to another cash account change only the cash line of their voucher", () =>
    withFactoryWorld(async (w) => {
      const { ids } = await advances(w, 1);
      const [advance, fee, old, till] = [
        await ledgerOf(w, "ADV", "Asset"),
        await ledgerOf(w, "FEE", "Income"),
        await ledgerOf(w, "OLD", "Cash"),
        await ledgerOf(w, "NEW", "Cash"),
      ];
      const voucher = await voucherOf(
        w,
        [
          [advance, "11", "0"],
          [fee, "0", "1"],
          [old, "0", "10"],
        ],
        { voucher_number: `PAYMENT-ADV-${ids[0]}-1`, voucher_type: "Payment" }
      );
      const res = await w.agent
        .post("/api/factory/advances/bulk-update-cash-account")
        .send({ advanceIds: ids, cashAccountId: till });
      expect(res.status, res.text).toBe(200);
      const accounts = "SELECT ledger_account_id AS id FROM voucher_entries WHERE voucher_id = $1 ORDER BY id";
      expect(await w.q(accounts, [voucher])).toEqual([{ id: advance }, { id: fee }, { id: till }]);
      expect(await linesOf(w, voucher)).toHaveLength(3);
    }));

  it("print on as many pages as the statement needs", () =>
    withFactoryWorld(async (w) => {
      const { worker, add } = await advances(w, 34);
      const pages: number[] = [];
      for (let n = 0; n < 14; n += 1) {
        const res = await w.agent
          .get(`/api/factory/workers/${worker}/statement-pdf?startDate=2026-05-01&endDate=2026-05-31`)
          .buffer(true)
          .parse((stream, done) => {
            const chunks: Buffer[] = [];
            stream.on("data", (chunk: Buffer) => chunks.push(chunk));
            stream.on("end", () => done(null, Buffer.concat(chunks)));
          });
        expect(res.status).toBe(200);
        pages.push((res.body.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length);
        await add();
      }
      expect(pages).toEqual([...pages].sort((a, b) => a - b));
      expect(new Set(pages)).toEqual(new Set([1, 2]));
    }));
});

describe("a salary advance", () => {
  it("sent twice with the same request is paid once", () =>
    withFactoryWorld(
      async (w) => {
        const employee = await rowInserter(w.one)("employees", {
          company_id: w.companyId,
          code: `${w.tag}E`,
          first_name: "Ann",
          last_name: "Clerk",
          join_date: "2026-01-01",
        });
        const till = await ledgerOf(w, "TILL", "Cash");
        const body = {
          employeeId: employee,
          amount: "25.00",
          advanceDate: "2026-05-04",
          cashAccountId: till,
          clientRequestId: `${w.tag}-advance-1`,
        };
        const first = await w.agent.post("/api/salary-advances").send(body);
        expect(first.status, first.text).toBe(201);
        const again = await w.agent.post("/api/salary-advances").send(body);
        expect(again.body.id).toBe(first.body.id);
        expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toHaveLength(1);
        await w.q("UPDATE salary_advances SET amount = 20, remaining_balance = 25 WHERE id = $1", [first.body.id]);
      },
      { companyType: "erp" }
    ));
});

describe("a supplier statement", () => {
  it("counts an old foreign payment at its voucher rate, and leaves one without a rate out of the total", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: "Mill" });
      const till = await ledgerOf(w, "TILL", "Cash");
      const paid = async (exchange_rate: string | null) => {
        const voucher = await voucherOf(w, [[till, "0", "100"]], {
          currency: "EUR",
          exchange_rate,
          voucher_type: "Payment",
        });
        await insert("voucher_entries", {
          company_id: w.companyId,
          voucher_id: voucher,
          factory_supplier_id: supplier,
          debit_amount: "100",
          credit_amount: "0",
        });
      };
      await asStoredEvidence(w, () => paid("1.25"));
      const url = `/api/factory/suppliers/${supplier}/statement`;
      const one = await w.agent.get(url);
      expect(one.status, one.text).toBe(200);
      await asStoredEvidence(w, () => paid(null));
      const two = await w.agent.get(url);
      expect(two.body.supplier).toEqual(one.body.supplier);
      expect(JSON.stringify(one.body)).toContain("125");
    }));
});

describe("factory requests without their figures", () => {
  it("are refused with the field that is missing", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: "Mill" });
      const container = await insert("factory_containers", {
        company_id: w.companyId,
        container_number: `${w.tag}C`,
        supplier_id: supplier,
        status: "OFFLOADED",
        arrival_date: "2026-06-08",
      });
      const stock = await insert("factory_raw_stock", {
        company_id: w.companyId,
        container_id: container,
        received_kg: "10",
        used_kg: "0",
      });
      await expectReplies(w, [
        [
          "get",
          `/api/factory/raw-stock/opening-balance/${stock}`,
          null,
          400,
          "This record is not an opening balance entry",
        ],
        [
          "post",
          "/api/factory/payroll/1/production-bonuses/decision",
          { decision: "APPROVED", items: [] },
          400,
          "Choose at least one production bonus allocation",
        ],
        [
          "post",
          `/api/factory/suppliers/${MISSING_ID}/bulk-fx-settlement`,
          {},
          400,
          "fromCurrencyCode, totalAmount, and fxRateToUsd are required",
        ],
      ]);
      const ready = await w.agent.get(`/api/factory/raw-stock/post-offload/readiness?supplierIds=${supplier}`);
      expect(ready.status, ready.text).toBe(200);
      const year = await w.agent
        .post("/api/insurance/import/preview")
        .field("year", "1899")
        .attach("file", Buffer.from("x"), "policies.xlsx");
      expect([year.status, year.body.message]).toEqual([400, "Choose a valid workbook year"]);
    }));
});

describe("a planned group of rental payments", () => {
  it("that is not there or already posted cannot be cancelled", () =>
    withFactoryWorld(
      (w) =>
        expectReplies(w, [
          [
            "delete",
            "/api/properties/rental/payments/scheduled/none",
            {},
            404,
            "Scheduled payment group not found or already posted",
          ],
        ]),
      { companyType: "properties" }
    ));
});
