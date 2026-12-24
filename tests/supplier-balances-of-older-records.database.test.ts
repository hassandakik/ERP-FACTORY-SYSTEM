/**
 * Older factory suppliers' records carry no currency, no arrival date and no
 * names. They count as US dollars and must read the same in the supplier
 * list, the balance, the statements and the raw material reconciliation.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

async function olderRecords(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const broker = await insert("factory_suppliers", { company_id, name: "Broker", is_broker: true });
  const ann = await insert("factory_suppliers", { company_id, name: "Ann", parent_id: broker });
  const solo = await insert("factory_suppliers", { company_id, name: "Solo" });
  const container = (supplier_id: number, container_number: string, extra: object = {}) =>
    insert("factory_containers", {
      company_id,
      supplier_id,
      container_number,
      status: "OFFLOADED",
      currency_code: null,
      freight_currency_code: null,
      commission_currency_code: null,
      total_kg: "100",
      rate_per_kg: "2",
      ...extra,
    });
  const older = async (supplier_id: number, tag: string, second: object = {}) => {
    const id = await container(supplier_id, `${tag}1`, {
      freight: "10",
      commission_amount: "5",
      commission_supplier_id: supplier_id,
      other_charges: "3",
      other_charges_supplier_id: supplier_id,
    });
    await container(supplier_id, `${tag}2`, second);
    await insert("factory_container_other_charges", {
      company_id,
      container_id: id,
      amount: "4",
      description: "",
      currency_code: null,
    });
    await insert("factory_offload_additional_charges", {
      company_id,
      container_id: id,
      supplier_id,
      amount: "6",
      amount_usd: "6",
      description: "",
      currency_code: null,
    });
    await insert("factory_supplier_payments", {
      company_id,
      supplier_id,
      amount: "50",
      amount_usd: "50",
      date: "2026-05-02",
    });
    return id;
  };
  await older(ann, "ANN");
  // Freight the factory paid itself is not owed to the supplier.
  await older(solo, "SOLO", { freight: "99", freight_paid_by: "own" });
  const voucher_id = await insert("vouchers", {
    company_id,
    voucher_number: "PAY-1",
    voucher_type: "Payment",
    voucher_date: "2026-05-03",
    total_amount: "20",
  });
  await insert("voucher_entries", { voucher_id, factory_supplier_id: solo, debit_amount: "20", credit_amount: "0" });
  return { broker, ann, solo };
}

describe("suppliers whose records name no currency", () => {
  it("shows one supplier's containers, charges and payments in dollars, without freight the factory paid", async () => {
    await withFactoryWorld(async (w) => {
      const { solo } = await olderRecords(w);
      const balance = await ok(w, "get", `/api/factory/suppliers/${solo}/balance`);
      // Goods 400, freight 10, commission 5, charges 3 and 6, less payments of 50 and 20.
      expect(balance.operationalMemo).toMatchObject({ outstandingUsd: "354.00", fxUnresolved: false });
      expect(balance).toMatchObject({ ledgerBalance: -20, notInLedgerTotal: "415.00" });
      const statement = await ok(w, "get", `/api/factory/suppliers/${solo}/statement`);
      expect(statement.statement).toEqual([
        expect.objectContaining({ containerNumber: "SOLO1", currencyCode: "USD", freight: "10.00", value: "210.00" }),
        expect.objectContaining({
          containerNumber: "SOLO2",
          freightCurrencyCode: "USD",
          freight: "0.00",
          value: "200.00",
        }),
      ]);
      expect(statement.offloadCharges).toContainEqual(
        expect.objectContaining({ description: "Other Charges", amount: "3.00", currencyCode: "USD" })
      );
      expect(statement.summary).toMatchObject({
        totalValue: "410.00",
        totalPayments: "70.00",
        ledgerBalance: "-20.00",
      });
    });
  });

  it("carries a linked supplier's records into the broker's statements and the reconciliation", async () => {
    await withFactoryWorld(async (w) => {
      const { broker, ann } = await olderRecords(w);
      const { currencyLedgers } = await ok(w, "get", `/api/factory/suppliers/${broker}/broker-statement`);
      expect(currencyLedgers).toHaveLength(1);
      const [usd] = currencyLedgers;
      expect(usd).toMatchObject({
        currencyCode: "USD",
        totalValue: "400.00",
        totalFreight: "10.00",
        netBalance: "373.00",
      });
      expect(usd.rows.map((row: { description: string; amount: number }) => [row.description, row.amount])).toEqual([
        ["Payment — Ann", -50],
        ["ANN1 - Ann", 200],
        ["Freight - ANN1 (Ann)", 10],
        ["ANN2 - Ann", 200],
        ["Additional Charge — Ann", 6],
        ["Other Charge — ANN1", 4],
        ["Other Charges — ANN1 (Ann → Ann)", 3],
      ]);
      const visual = await ok(w, "get", `/api/factory/suppliers/${broker}/broker-visual-statement`);
      expect(visual).toMatchObject({ creditByCurrency: { USD: 415 }, paidByCurrency: { USD: 50 } });
      const list: { id: number; operationalMemo: object }[] = await ok(
        w,
        "get",
        "/api/factory/suppliers/with-balances"
      );
      expect(list.find((row) => row.id === ann)?.operationalMemo).toMatchObject({
        currencyBalances: [{ currencyCode: "USD", balance: 366, fxRateToUsd: 1 }],
        fxUnresolved: false,
      });
      const { reconciliation } = await ok(w, "get", "/api/factory/suppliers/fx-diagnostic");
      expect(reconciliation.unresolvedFxRows).toEqual([]);
      expect(reconciliation.supplierBalanceByCurrency).toContainEqual(
        expect.objectContaining({
          supplierId: ann,
          grossExposureByCurrency: { USD: 423 },
          paymentsByCurrency: { USD: 50 },
          netBalanceUsd: 373,
        })
      );
    });
  });
});
