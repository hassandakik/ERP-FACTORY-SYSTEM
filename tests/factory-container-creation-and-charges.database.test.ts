/** Factory containers: what creating, editing, charging and deleting one posts, and what is refused. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";
import { closeBooks, ledger } from "./helpers/dispatchFlowFixture";
import { MISSING_ID, expectReplies, factoryRate, ok } from "./helpers/routeReplies";

const BASE = "/api/factory/containers";
const supplier = (w: FactoryWorld, name: string, extra: object = {}) =>
  rowInserter(w.one)("factory_suppliers", { company_id: w.companyId, name, ...extra });

/** Debit / credit totals per live voucher whose number starts with `prefix`. */
const vouchersOf = (w: FactoryWorld, prefix: string) =>
  w.q(
    `SELECT v.voucher_type AS type, v.voucher_date::text AS date, v.currency, v.exchange_rate::float AS rate,
            SUM(e.transaction_debit_amount)::float AS debit, SUM(e.transaction_credit_amount)::float AS credit,
            MAX(e.factory_supplier_id) AS supplier
       FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id
      WHERE v.company_id = $1 AND v.voucher_number LIKE $2 AND v.deleted_at IS NULL
      GROUP BY v.id ORDER BY v.id`,
    [w.companyId, `${prefix}%`]
  );

describe("creating a factory container", () => {
  it("posts goods and freight in their own currencies and names the payer", () =>
    withFactoryWorld(async (w) => {
      await factoryRate(w, "EUR", "1.25");
      const goods = await supplier(w, "Goods House");
      const carrier = await supplier(w, "Carrier");
      const bank = await ledger(w, "BANK", "Bank");
      const body = {
        containerNumber: "ABCU1",
        supplierId: goods,
        totalKg: "1000",
        ratePerKg: "0.5",
        currencyCode: "EUR",
      };

      const bySupplier = await ok(w, "post", BASE, {
        ...body,
        arrivalDate: "2026-05-04",
        freight: "200",
        freightCurrencyCode: "USD",
        freightSupplierId: carrier,
      });
      expect(Number(bySupplier.ratePerKgUsd)).toBe(0.625);
      expect(await vouchersOf(w, `FACTORY-IMPORT-${bySupplier.id}-`)).toMatchObject([
        { date: "2026-05-04", currency: "EUR", rate: 1.25, debit: 500, credit: 500, supplier: goods },
      ]);
      expect(await vouchersOf(w, `FACTORY-FREIGHT-${bySupplier.id}`)).toMatchObject([
        { type: "Journal", date: "2026-05-04", currency: "USD", debit: 200, credit: 200, supplier: carrier },
      ]);

      const own = await ok(w, "post", BASE, {
        ...body,
        containerNumber: "ABCU2",
        freight: "80",
        freightPaidBy: "own",
        freightOwnAccountId: bank,
      });
      const [freight] = await vouchersOf(w, `FACTORY-FREIGHT-${own.id}`);
      // Freight without a currency of its own is in US dollars, whatever the goods are in.
      expect(freight).toMatchObject({ type: "Payment", currency: "USD", debit: 80, credit: 80, supplier: null });

      const bare = await ok(w, "post", BASE, { containerNumber: "ABCU3" });
      expect(await vouchersOf(w, `FACTORY-IMPORT-${bare.id}-`)).toEqual([]);
      const [row] = await w.q(`SELECT description FROM factory_daybook_entries WHERE reference_id = $1`, [bare.id]);
      expect(row.description).toBe("ABCU3");
    }));

  it("refuses unknown payers, missing rates and dates in closed books, and stores nothing", () =>
    withFactoryWorld(async (w) => {
      const goods = await supplier(w, "Goods House");
      const body = { containerNumber: "ABCU1", supplierId: goods, totalKg: "10", ratePerKg: "1" };
      const freight = { ...body, freight: "5" };
      await closeBooks(w, "2025-12-31");
      await expectReplies(w, [
        ["post", BASE, freight, 400, "Select the freight supplier"],
        ["post", BASE, { ...freight, freightSupplierId: MISSING_ID }, 400, "must belong to this company"],
        ["post", BASE, { ...freight, freightPaidBy: "own" }, 400, "freightOwnAccountId is required"],
        ["post", BASE, { ...body, currencyCode: "EUR" }, 409],
        ["post", BASE, { ...body, currencyCode: "EUR", fxRateSource: "manual", fxRateToUsd: "0" }, 400],
        ["post", BASE, { ...body, arrivalDate: "2025-06-01" }, 409, /closed/i],
      ]);
      expect(await w.q(`SELECT id FROM factory_containers WHERE company_id = $1`, [w.companyId])).toEqual([]);
    }));
});

describe("editing a factory container", () => {
  it("moves the freight journal with the arrival date and retires it when freight is removed", () =>
    withFactoryWorld(async (w) => {
      const carrier = await supplier(w, "Carrier");
      const bank = await ledger(w, "BANK", "Bank");
      const { id } = await ok(w, "post", BASE, {
        containerNumber: "MOVE1",
        supplierId: carrier,
        totalKg: "100",
        ratePerKg: "1",
        freight: "50",
        freightSupplierId: carrier,
        arrivalDate: "2026-05-04",
      });
      const url = `${BASE}/${id}`;
      await ok(w, "patch", url, { arrivalDate: "2026-05-20" });
      expect(await vouchersOf(w, `FACTORY-FREIGHT-${id}`)).toMatchObject([{ date: "2026-05-20", debit: 50 }]);

      await ok(w, "patch", url, { freight: "60", freightPaidBy: "own", freightOwnAccountId: bank });
      expect(await vouchersOf(w, `FACTORY-FREIGHT-${id}`)).toMatchObject([
        { type: "Payment", debit: 60, credit: 60, supplier: null },
      ]);
      await expectReplies(w, [
        [
          "patch",
          url,
          { freightPaidBy: "supplier", freightSupplierId: MISSING_ID },
          400,
          "must belong to this company",
        ],
        ["patch", `${BASE}/${MISSING_ID}`, { notes: "x" }, 404, /not found/],
      ]);

      await ok(w, "patch", url, { freight: "0" });
      expect(await vouchersOf(w, `FACTORY-FREIGHT-${id}`)).toEqual([]);
    }));

  it("refuses to change goods while two live import journals exist", () =>
    withFactoryWorld(async (w) => {
      const goods = await supplier(w, "Goods House");
      const { id } = await ok(w, "post", BASE, {
        containerNumber: "DUP1",
        supplierId: goods,
        totalKg: "100",
        ratePerKg: "1",
      });
      await rowInserter(w.one)("vouchers", {
        company_id: w.companyId,
        voucher_number: `FACTORY-IMPORT-${id}-9`,
        voucher_type: "Journal",
        voucher_date: "2026-05-01",
        total_amount: 1,
      });
      await expectReplies(w, [["patch", `${BASE}/${id}`, { totalKg: "120" }, 409, "Multiple live import journals"]]);
    }));

  it("deletes a container with its journals and daybook rows, once", () =>
    withFactoryWorld(async (w) => {
      const goods = await supplier(w, "Goods House");
      const body = { supplierId: goods, totalKg: "100", ratePerKg: "1" };
      const first = await ok(w, "post", BASE, { ...body, containerNumber: "DEL1" });
      const second = await ok(w, "post", BASE, { ...body, containerNumber: "DEL2" });
      await rowInserter(w.one)("factory_raw_stock", {
        company_id: w.companyId,
        container_id: second.id,
        received_kg: 0,
      });
      await ok(w, "delete", `${BASE}/${second.id}`);
      expect(await vouchersOf(w, `FACTORY-IMPORT-${second.id}-`)).toEqual([]);
      expect(await vouchersOf(w, `FACTORY-IMPORT-${first.id}-`)).toHaveLength(1);
      await expectReplies(w, [
        ["post", BASE, { ...body, containerNumber: "DEL1" }, 409, "already exists"],
        ["delete", `${BASE}/${MISSING_ID}`, null, 404],
        ["post", `${BASE}/bulk-delete`, { ids: [MISSING_ID] }, 404, "No containers found"],
      ]);
    }));
});

describe("other charges of a container", () => {
  it("creates the account, posts each amount at the right rate and replaces earlier charges", () =>
    withFactoryWorld(async (w) => {
      const { id } = await ok(w, "post", BASE, {
        containerNumber: "CHG1",
        currencyCode: "EUR",
        fxRateSource: "manual",
        fxRateToUsd: "1.5",
        arrivalDate: "2026-05-04",
      });
      const url = `${BASE}/${id}/other-charges/sync`;
      const first = await ok(w, "post", url, {
        charges: [
          { description: "Port storage", amount: "40" },
          { description: "Inspection", amount: "10", currencyCode: "USD" },
          { description: "Waived", amount: "0" },
        ],
      });
      expect(first.total).toBe("50.00");
      expect(await vouchersOf(w, `FACTORY-OC-${id}-`)).toMatchObject([
        { date: "2026-05-04", currency: "EUR", rate: 1.5, debit: 40, credit: 40 },
        { currency: "USD", rate: 1, debit: 10, credit: 10 },
      ]);
      const [account] = await w.q(
        `SELECT name FROM ledger_accounts WHERE company_id = $1 AND code = 'OC_PORT_STORAGE'`,
        [w.companyId]
      );
      expect(account.name).toBe("Port storage");

      const cleared = await ok(w, "post", url, { charges: [] });
      expect(cleared).toEqual({ charges: [], total: "0.00" });
      expect(await vouchersOf(w, `FACTORY-OC-${id}-`)).toEqual([]);
    }));

  it("refuses a charge it cannot value", () =>
    withFactoryWorld(async (w) => {
      const { id } = await ok(w, "post", BASE, { containerNumber: "CHG2" });
      const url = `${BASE}/${id}/other-charges/sync`;
      await expectReplies(w, [
        ["post", url, { charges: [{ amount: "5" }] }, 400, "Charge description is required"],
        ["post", url, { charges: [{ description: "Fee", amount: "abc" }] }, 400, "Invalid amount for Fee"],
        ["post", url, { charges: [{ description: "Fee", amount: "5", currencyCode: "GBP" }] }, 409],
        ["post", `${BASE}/${MISSING_ID}/other-charges/sync`, { charges: [] }, 404, "Container not found"],
      ]);
      await w.q(
        `UPDATE factory_containers SET currency_code = 'EUR', fx_rate_confirmed = false, fx_rate_to_usd = 1 WHERE id = $1`,
        [id]
      );
      await expectReplies(w, [["post", url, { charges: [{ description: "Fee", amount: "5" }] }, 400, /EUR/]]);
    }));
});
