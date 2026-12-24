/**
 * A broker with two linked suppliers: containers, payments, journals, currency
 * transfers and charges read back as statements, balances and downloads, and
 * one foreign amount settled across the whole group.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, factoryRate, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

async function group(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const supplier = (name: string, extra: object = {}) => insert("factory_suppliers", { company_id, name, ...extra });
  const broker = await supplier("Broker", { is_broker: true, opening_balance: "5" });
  const linked = { parent_id: broker };
  const ann = await supplier("Ann", linked);
  const bob = await supplier("Bob", linked);
  const container = (supplier_id: number, container_number: string, extra: object) =>
    insert("factory_containers", {
      company_id,
      supplier_id,
      container_number,
      status: "OFFLOADED",
      currency_code: "AUD",
      fx_rate_to_usd: "0.5",
      fx_rate_confirmed: true,
      freight: "0",
      ...extra,
    });
  const first = await container(ann, "A1", {
    total_kg: "1000",
    rate_per_kg: "1",
    freight: "100",
    freight_currency_code: "USD",
    commission_amount: "50",
    commission_currency_code: "USD",
    commission_supplier_id: broker,
    other_charges: "20",
    other_charges_currency_code: "AUD",
    other_charges_supplier_id: bob,
    arrival_date: "2026-05-01",
  });
  const second = await container(ann, "A2", { total_kg: "500", rate_per_kg: "1", arrival_date: "2026-05-20" });
  const third = await container(bob, "B1", {
    total_kg: "200",
    rate_per_kg: "2",
    freight: "30",
    freight_currency_code: "AUD",
  });
  const sailing = await container(bob, "B2", { total_kg: "10", rate_per_kg: "2", status: "IN_TRANSIT" });
  const own = await container(broker, "K1", {
    total_kg: "100",
    rate_per_kg: "3",
    currency_code: "USD",
    fx_rate_to_usd: "1",
    arrival_date: "2026-05-10",
  });
  const charge = (container_id: number, amount: string, extra: object = {}) =>
    insert("factory_container_other_charges", { company_id, container_id, amount, description: "Port", ...extra });
  await charge(third, "8", { currency_code: "AUD" });
  await charge(sailing, "9", { currency_code: "AUD" });
  await insert("factory_offload_additional_charges", {
    company_id,
    container_id: first,
    supplier_id: ann,
    description: "Repack",
    amount: "7",
    amount_usd: "7",
    currency_code: "USD",
    fx_rate_to_usd: "1",
  });
  return { broker, ann, bob, first, second, third, sailing, own };
}

type Section = { currencyCode: string; netBalance: string; rows: { type: string; ref: string; amount: number }[] };

describe("a broker's group of suppliers", () => {
  it("does not count freight the factory paid itself as owed to a supplier", () =>
    withFactoryWorld(async (w) => {
      await factoryRate(w, "AUD", "0.5");
      const g = await group(w);
      const read = async () => {
        const visual = await ok(w, "get", `/api/factory/suppliers/${g.broker}/broker-visual-statement`);
        const statement = await ok(w, "get", `/api/factory/suppliers/${g.broker}/statement`);
        const bob = statement.linkedSupplierGroups.find(
          (linked: { supplierId: number }) => linked.supplierId === g.bob
        );
        const { totalValue, containers } = bob.currencyGroups[0];
        const paid = (rows: { containerNumber: string }[]) => rows.find((row) => row.containerNumber === "B1");
        return {
          credit: visual.creditByCurrency,
          shown: paid(visual.containers),
          totalValue,
          linked: paid(containers),
        };
      };
      // Bob: goods 400 and 20, and the 30 of freight Bob paid.
      expect(await read()).toMatchObject({
        credit: { AUD: 1950 },
        shown: { freightAmount: 30 },
        totalValue: "450.00",
        linked: { freight: "30.00", value: "430.00" },
      });
      await w.q("UPDATE factory_containers SET freight_paid_by = $1 WHERE id = $2", ["own", g.third]);
      expect(await read()).toMatchObject({
        credit: { AUD: 1920 },
        shown: { freightAmount: 0 },
        totalValue: "420.00",
        linked: { freight: "0.00", value: "400.00" },
      });
    }));

  it("reads as one statement per currency, with every transfer, payment and charge", () =>
    withFactoryWorld(async (w) => {
      await factoryRate(w, "AUD", "0.5");
      const g = await group(w);
      const cash = await ledger(w, "1001", "Cash");
      const pay = (supplierId: number, amount: string, extra: object = {}) => ({
        supplierId,
        amount,
        amountUsd: amount,
        currencyCode: "USD",
        fxRateToUsd: "1",
        date: "2026-06-01",
        paidFromAccountId: cash,
        ...extra,
      });
      const payments = "/api/factory/supplier-payments";
      const aud = { currencyCode: "AUD", fxRateToUsd: "0.5", amountUsd: "50" };
      const inAud = await ok(w, "post", payments, pay(g.ann, "100", { ...aud, notes: "Wire" }));
      const own = await ok(w, "post", payments, pay(g.broker, "40", { paidFromAccountId: null }));
      await ok(w, "post", "/api/vouchers/journal", {
        voucherDate: "2026-06-02",
        entries: [
          { type: "DR", accountType: "factorySupplier", accountId: g.bob, amount: "12" },
          { type: "CR", accountType: "ledger", accountId: cash, amount: "12" },
        ],
      });
      const move = (fromSupplierId: number, toSupplierId: number, currency: string, amount: string, usd: string) => ({
        fromSupplierId,
        toSupplierId,
        fromCurrencyCode: currency,
        fromAmount: amount,
        fxRateToUsd: currency === "USD" ? "1" : "0.5",
        toAmountUsd: usd,
        date: "2026-06-03",
      });
      const transfers = "/api/factory/supplier-fx-transfers";
      const inward = await ok(w, "post", transfers, move(g.ann, g.broker, "AUD", "200", "100"));
      await ok(w, "post", transfers, move(g.broker, g.bob, "USD", "25", "25"));
      const sideways = await ok(w, "post", transfers, move(g.ann, g.bob, "AUD", "10", "5"));

      const url = `/api/factory/suppliers/${g.broker}/broker-statement`;
      const statement = async (query = "") => {
        const body = await ok(w, "get", `${url}${query}`);
        const sections: Section[] = body.currencyLedgers;
        return Object.fromEntries(sections.map((section) => [section.currencyCode, section]));
      };
      const { AUD, USD } = await statement();
      const show = (section: Section) =>
        section.rows.map((row) => `${row.type} ${row.amount}`).sort((a, b) => a.localeCompare(b));
      expect(show(AUD)).toEqual([
        "container 1000",
        "container 400",
        "container 500",
        "freight 30",
        "fx_out -10",
        "fx_out -200",
        "other_charge 20",
        "other_charge 8",
        "payment -100",
      ]);
      expect(AUD.netBalance).toBe("1648.00");
      expect(show(USD)).toEqual([
        "commission 50",
        "container 300",
        "freight 100",
        "fx_in 100",
        "fx_out -25",
        "opening_balance 5",
        "other_charge 7",
        "payment -12",
        "payment -40",
      ]);
      expect(USD.netBalance).toBe("485.00");
      const sailing = await statement("?includeOtw=true");
      expect(sailing.AUD.netBalance).toBe("1677.00");
      const file = await w.agent.get(`${url}/export?includeOtw=true`);
      expect([file.status, file.headers["content-type"]]).toEqual([200, expect.stringContaining("spreadsheet")]);

      const visual = `/api/factory/suppliers/${g.broker}/broker-visual-statement`;
      const all = await ok(w, "get", visual);
      expect(all.creditByCurrency).toEqual({ AUD: 1950, USD: 450 });
      expect(all.paidByCurrency).toEqual({ AUD: 300, USD: 27 });
      const may = await ok(w, "get", `${visual}?from=2026-05-05&to=2026-05-31`);
      expect(may.containers.map((row: { id: number }) => row.id)).toEqual([g.own, g.second]);
      expect(may.payments).toEqual([]);

      const direct = await ok(w, "get", `/api/factory/suppliers/${g.broker}/direct-containers`);
      expect(direct.map((row: { id: number }) => row.id)).toEqual([g.own]);
      expect((await ok(w, "get", `${payments}?supplierId=${g.broker}`)).length).toBe(2);
      for (const id of [g.broker, g.ann, g.bob]) {
        const single = await ok(w, "get", `/api/factory/suppliers/${id}/statement`);
        expect(JSON.stringify(single)).toContain("FX");
      }
      const balances = await ok(w, "get", "/api/factory/suppliers/with-balances");
      expect(JSON.stringify(balances)).toContain("Ann");

      const bad = (body: object, status: number, message: string): Reply => ["post", payments, body, status, message];
      await expectReplies(w, [
        bad(pay(g.ann, "5", { currencyCode: "AUD", fxRateToUsd: "0" }), 400, "without an explicit exchange rate"),
        bad(pay(MISSING_ID, "5"), 404, "Supplier not found"),
        bad(pay(g.ann, "5", { paidFromAccountId: MISSING_ID }), 404, "Payment account not found"),
        ["post", transfers, move(MISSING_ID, g.bob, "AUD", "10", "5"), 404, "From-supplier not found"],
        ["post", transfers, move(g.bob, MISSING_ID, "AUD", "10", "5"), 404, "To-supplier not found"],
        ["delete", `${transfers}/${MISSING_ID}`, null, 404, "Transfer not found"],
        ["get", `/api/factory/suppliers/${MISSING_ID}/broker-statement`, null, 404, "Supplier not found"],
        ["get", `/api/factory/suppliers/${MISSING_ID}/broker-statement/export`, null, 404, "Supplier not found"],
        ["get", `/api/factory/suppliers/${MISSING_ID}/broker-visual-statement`, null, 404, "Supplier not found"],
        ["delete", `${transfers}/${sideways.id}`, null, 200],
        ["delete", `${transfers}/${inward.id}`, null, 200],
        ["delete", `${payments}/${inAud.id}`, null, 200],
        ["delete", `${payments}/${own.id}`, null, 200],
      ]);
      const undone = await statement();
      expect([undone.AUD.netBalance, undone.USD.netBalance]).toEqual(["1958.00", "425.00"]);
    }));

  it("is settled in one go, filling the oldest or the newest supplier first", () =>
    withFactoryWorld(async (w) => {
      await factoryRate(w, "AUD", "0.5");
      const g = await group(w);
      await w.q(`UPDATE factory_containers SET arrival_date = '2026-04-01' WHERE id = $1`, [g.third]);
      const url = `/api/factory/suppliers/${g.broker}/bulk-fx-settlement`;
      const body = (totalAmount: string, extra: object = {}) => ({
        fromCurrencyCode: "AUD",
        totalAmount,
        fxRateToUsd: "0.5",
        date: "2026-06-05",
        ...extra,
      });
      const dry = { dryRun: true };
      const split = async (values: object) => {
        const { transfers } = await ok(w, "post", url, values);
        return transfers.map((row: { supplierId: number; allocated: string; overpayment?: string }) => [
          row.supplierId,
          row.allocated,
          row.overpayment,
        ]);
      };
      expect(await split(body("500", dry))).toEqual([
        [g.bob, "430.0000", "0.0000"],
        [g.ann, "70.0000", "0.0000"],
      ]);
      expect(await split(body("1600", { ...dry, order: "newest" }))).toEqual([
        [g.ann, "1500.0000", "0.0000"],
        [g.bob, "100.0000", "0.0000"],
      ]);
      expect(await split(body("2000", dry))).toEqual([
        [g.bob, "430.0000", "0.0000"],
        [g.ann, "1570.0000", "70.0000"],
      ]);
      const prefetch = `/api/factory/suppliers/${g.broker}/bulk-fx-prefetch`;
      expect(JSON.stringify(await ok(w, "get", `${prefetch}?currency=AUD`))).toContain("Bob");
      await expectReplies(w, [
        ["post", url, body(""), 400, "fromCurrencyCode, totalAmount, and fxRateToUsd are required"],
        ["post", url, body("-5"), 400, "Amount and rate must be greater than zero"],
        ["post", url, body("5", { fromCurrencyCode: "GBP" }), 400, "No linked suppliers have an outstanding balance"],
        ["post", `/api/factory/suppliers/${g.ann}/bulk-fx-settlement`, body("5"), 400, "No active linked suppliers"],
        ["post", `/api/factory/suppliers/${MISSING_ID}/bulk-fx-settlement`, body("5"), 404],
      ]);
      const request = body("1200", { clientRequestId: `${w.tag}-bulk`, notes: "June" });
      expect(await split(request)).toEqual([
        [g.bob, "430.0000", undefined],
        [g.ann, "770.0000", undefined],
      ]);
      expect((await ok(w, "post", url, request)).replayed).toBe(true);
      const parts = () =>
        w.q(
          `SELECT container_id AS at, trim_scale(sum(allocated_amount))::text AS paid FROM factory_fx_allocations
           WHERE company_id = $1 GROUP BY 1 ORDER BY 1`,
          [w.companyId]
        );
      expect(await parts()).toEqual([
        { at: g.first, paid: "770" },
        { at: g.third, paid: "430" },
      ]);
      expect(await split(body("730", { order: "newest" }))).toEqual([[g.ann, "730.0000", undefined]]);
      await expectReplies(w, [["post", url, body("1"), 400, "outstanding balance in AUD"]]);
      const posted = await w.q(
        `SELECT trim_scale(sum(total_amount))::text AS usd FROM vouchers
         WHERE company_id = $1 AND voucher_number LIKE 'FACTORY-SFX-%'`,
        [w.companyId]
      );
      expect(posted).toEqual([{ usd: "965" }]);
    }));
});
