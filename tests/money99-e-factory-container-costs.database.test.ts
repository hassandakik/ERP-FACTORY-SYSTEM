/** Container charges, offloads, truck postings and wallets: unusual stored records are handled or refused. */
import { expect, it } from "vitest";

import type { factoryContainers } from "../shared/schema";
import { db, type DbTransaction } from "../server/db";
import { syncGoods } from "../server/services/factory/containers/containerGoodsJournal";
import { refreshFactoryWalletRevaluationsTx } from "../server/services/factory/factoryFxWalletRevaluationPosting";
import { getRawMaterialReconciliation } from "../server/services/factory/raw-material-reconciliation/rawMaterialReconciliation";
import { resolvePreviewChargeFx } from "../server/services/factory/post-offload-impact-preview/normalizePostOffloadImpactCharges";
import { applyPostOffloadChargeMutation } from "../server/services/factory/post-offload-charge/apply";
import type { OffloadPlan } from "../server/services/factory/rawStockOffload/offloadTypes";
import { retirePreOffloadVouchersTx } from "../server/services/factory/rawStockOffload/offloadVouchersTx";
import { finalizeTrip, loadingWithBales, postedTrip, dispatchBase } from "./helpers/dispatchFlowFixture";
import { fxDraftWorld } from "./helpers/fxWalletDraftWorld";
import { rowInserter } from "./helpers/insertRow";
import { whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf, linesOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
const actorOf = (w: FactoryWorld) => ({ userId: w.userId, username: w.username });
async function container(w: FactoryWorld, over: Row = {}) {
  const insert = (table: string, values: Row) => rowInserter(w.one)(table, { company_id: w.companyId, ...values });
  const supplier = await insert("factory_suppliers", {
    name: `${w.tag} Mill`,
    current_raw_material_cost_per_kg_usd: "2",
  });
  const id = await insert("factory_containers", {
    container_number: `${w.tag}C`,
    supplier_id: supplier,
    currency_code: "USD",
    fx_rate_to_usd: "1",
    fx_rate_confirmed: true,
    rate_per_kg: "2",
    rate_per_kg_usd: "2",
    total_kg: "100",
    status: "PENDING",
    arrival_date: "2026-06-08",
    ...over,
  });
  return { insert, supplier, id };
}

async function chargedContainer(w: FactoryWorld) {
  const c = await container(w, {
    actual_received_kg: "100",
    status: "OFFLOADED",
    final_payable_amount: "200",
    final_payable_amount_usd: "200",
  });
  await c.insert("factory_raw_stock", {
    container_id: c.id,
    received_kg: "100",
    used_kg: "0",
    cost_per_kg: "2",
    cost_per_kg_usd: "2",
  });
  const charges = `/api/factory/containers/${c.id}/post-offload-charges`;
  const ledgerAccountId = await ledgerOf(w, "CHG", "Expense");
  const created = await w.agent
    .post(charges)
    .send({ txDate: "2026-06-10", charges: [{ description: "Forklift", amount: "20", ledgerAccountId }] });
  expect(created.status, created.text).toBeLessThan(300);
  const [charge] = await w.q<{ id: number; daybook_entry_id: number }>(
    "SELECT id, daybook_entry_id FROM factory_offload_additional_charges WHERE container_id=$1",
    [c.id]
  );
  const rate = async () =>
    (
      await w.q<{ rate: number }>(
        "SELECT current_raw_material_cost_per_kg_usd::float8 AS rate FROM factory_suppliers WHERE id=$1",
        [c.supplier]
      )
    )[0].rate;
  return { ...c, charge, url: `${charges}/${charge.id}`, rate };
}

it("undoing an old charge puts the supplier back on the reviewed rate it had before", async () => {
  await withFactoryWorld(async (w) => {
    const c = await chargedContainer(w);
    expect(await c.rate()).toBe(2.2);
    await w.q(
      "UPDATE factory_offload_additional_charges SET supplier_locked_rate_before=NULL, created_at='2099-01-01' WHERE id=$1",
      [c.charge.id]
    );
    const change = { companyId: w.companyId, containerId: c.id, chargeId: c.charge.id, txDate: "2026-06-11" };
    await expect(
      inTx((tx) => applyPostOffloadChargeMutation(tx, { ...change, action: "LEGACY_REBUILD" }))
    ).rejects.toThrow("legacyBaselineRate is required for LEGACY_REBUILD");
    expect(await c.rate()).toBe(2.2);
    await inTx((tx) => applyPostOffloadChargeMutation(tx, { ...change, action: "UNDO", legacyBaselineRate: 2.05 }));
    expect(await c.rate()).toBe(2.05);
  });
});

it("a charge with two daybook entries is reviewed by hand before it is undone", async () => {
  await withFactoryWorld(async (w) => {
    const c = await chargedContainer(w);
    await w.q(
      `INSERT INTO factory_daybook_entries(company_id,tx_date,tx_type,reference_id,reference_table,description,currency_code,
         amount_currency,fx_rate_to_usd,amount_usd,meta_json)
       SELECT company_id,tx_date,tx_type,reference_id,reference_table,description,currency_code,amount_currency,
         fx_rate_to_usd,amount_usd,meta_json FROM factory_daybook_entries WHERE id=$1`,
      [c.charge.daybook_entry_id]
    );
    await w.q("UPDATE factory_offload_additional_charges SET daybook_entry_id=NULL WHERE id=$1", [c.charge.id]);
    const undone = await w.agent.delete(c.url).send({ undoDate: "2026-06-11" });
    expect([undone.status, undone.body.message]).toEqual([
      500,
      `Multiple daybook entries matched charge ${c.charge.id} — manual review required before edit/undo.`,
    ]);
    expect(await c.rate()).toBe(2.2);
  });
});

it("a charge in the container's currency needs the container's confirmed rate", async () => {
  const charges = [{ description: "Truck", amount: "5", currencyCode: "EUR" }];
  await expect(
    resolvePreviewChargeFx({
      companyId: 1,
      transactionDate: "2026-06-10",
      containerCurrency: "EUR",
      containerFxRate: 1.1,
      containerFxDate: null,
      containerFxConfirmed: false,
      charges,
    } as object as Parameters<typeof resolvePreviewChargeFx>[0])
  ).rejects.toThrow("Container FX rate for EUR is not confirmed. Confirm it before adding this charge.");
});

it("a first offload books its commission; a commission whose rate cannot be found stops the offload", async () => {
  await withFactoryWorld(async (w) => {
    const c = await container(w);
    const ledgerAccountId = await ledgerOf(w, "COMM", "Expense");
    const offload = (commission: Row) =>
      w.agent.post("/api/factory/raw-stock/offload").send({
        containerId: c.id,
        receivedKg: "100",
        costPerKg: "2",
        currencyCode: "USD",
        fxRateToUsd: "1",
        offloadDate: "2026-06-10",
        commission: {
          personName: "Agent",
          commissionType: "FIXED",
          commissionRate: "10",
          ledgerAccountId,
          ...commission,
        },
      });
    const stored = () =>
      w.q("SELECT commission_total::float8 AS total FROM factory_container_commissions WHERE container_id=$1", [c.id]);
    const failed = await whileFailing(w, /factory_fx_rates/, () => offload({ currencyCode: "EUR" }));
    expect(failed.status).toBeGreaterThanOrEqual(400);
    expect(await stored()).toEqual([]);
    const done = await offload({});
    expect(done.status, done.text).toBeLessThan(300);
    expect(await stored()).toEqual([{ total: 10 }]);
    const daybook = await w.q(
      "SELECT amount_usd::float8 AS usd FROM factory_daybook_entries WHERE company_id=$1 ORDER BY id",
      [w.companyId]
    );
    expect(daybook).toContainEqual({ usd: 10 });
  });
});

it("vouchers booked before the container arrived are retired when it is offloaded", async () => {
  await withFactoryWorld(async (w) => {
    const freight = await voucherOf(w, [], { voucher_number: "FACTORY-FREIGHT-77-1", source_module: "FACTORY" });
    const other = await voucherOf(w, [], { voucher_number: "FACTORY-FREIGHT-771", source_module: "FACTORY" });
    const plan = { request: { companyId: w.companyId, containerId: 77 } } as OffloadPlan;
    await inTx((tx) => retirePreOffloadVouchersTx(tx, plan, actorOf(w)));
    const live = await w.q("SELECT id FROM vouchers WHERE id = ANY($1) AND deleted_at IS NULL", [[freight, other]]);
    expect(live).toEqual([{ id: other }]);
  });
});

it("a posted truck whose posting record is missing is neither replayed nor reversed", async () => {
  await withFactoryWorld(async (w) => {
    const { orderId, bales } = await loadingWithBales(w, ["100.00"]);
    const { dispatchId, preview } = await postedTrip(
      w,
      orderId,
      bales.map((bale) => bale.reference)
    );
    await asStoredEvidence(w, () => w.q("DELETE FROM factory_dispatch_trip_postings WHERE order_id=$1", [orderId]));
    const before = await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId]);
    const again = await finalizeTrip(w, orderId, dispatchId, {
      confirm: true,
      sourceFingerprint: preview.source?.sourceFingerprint,
      chargeFingerprint: preview.chargeFingerprint,
    });
    const reversed = await w.agent
      .post(`${dispatchBase(orderId)}/${dispatchId}/financial-reverse`)
      .send({ confirm: true, reason: "The truck was loaded with the wrong bales" });
    expect([again.status, again.body.message, reversed.status, reversed.body.message]).toEqual([
      409,
      "The original financial posting evidence is missing; accounting review required",
      409,
      "Original immutable posting evidence is missing",
    ]);
    expect(await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual(before);
  });
});

it("a goods import journal of an unusual shape is reviewed before the goods change", async () => {
  await withFactoryWorld(async (w) => {
    const c = await container(w);
    const cost = await ledgerOf(w, "IMPORT", "Expense");
    const voucher = await voucherOf(w, [[cost, "200", "0"]]);
    await w.q(
      "INSERT INTO voucher_entries(company_id,voucher_id,factory_supplier_id,debit_amount,credit_amount) VALUES($1,$2,$3,0,200)",
      [w.companyId, voucher, c.supplier]
    );
    type Plan = Parameters<typeof syncGoods>[3];
    const sync = (over: Partial<typeof factoryContainers.$inferSelect>) =>
      inTx((tx) =>
        syncGoods(
          tx,
          { actor: actorOf(w), voucherDate: () => "2026-06-15" } as Parameters<typeof syncGoods>[1],
          {
            id: c.id,
            companyId: w.companyId,
            supplierId: c.supplier,
            totalKg: "100",
            ratePerKg: "3",
            currencyCode: "USD",
            fxRateToUsd: "1",
            fxRateConfirmed: true,
            ...over,
          } as typeof factoryContainers.$inferSelect,
          { existingImports: [{ id: voucher }] } as Plan
        )
      );
    await expect(sync({ totalKg: "0" })).rejects.toThrow(/cannot lose its purchase supplier or goods amount/);
    await asStoredEvidence(w, () =>
      w.q("UPDATE voucher_entries SET base_debit_amount=NULL, transaction_currency=NULL WHERE voucher_id=$1", [voucher])
    );
    await expect(sync({ currencyCode: "EUR", fxRateToUsd: "1.1" })).rejects.toThrow(
      /unconverted historical FX entries/
    );
    await w.q(
      "UPDATE voucher_entries SET factory_supplier_id=NULL, ledger_account_id=$2 WHERE voucher_id=$1 AND credit_amount>0",
      [voucher, cost]
    );
    await expect(sync({})).rejects.toThrow(/unexpected entry shape/);
    expect(await linesOf(w, voucher)).toEqual([
      [cost, "200.00", "0.00"],
      [cost, "0.00", "200.00"],
    ]);
  });
});

it("a EUR wallet is not revalued without an account for the gain or loss", async () => {
  await withFactoryWorld(async (w) => {
    await fxDraftWorld(w);
    const empty = await ledgerOf(w, "W2", "Asset", { name: "A second wallet" });
    const insert = rowInserter(w.one);
    const company_id = w.companyId;
    await insert("factory_fx_agent_wallets", {
      company_id,
      ledger_account_id: empty,
      opening_usd: "0",
      activated_on: "2026-01-01",
    });
    await w.q(
      "INSERT INTO factory_fx_rates(company_id,currency_code,effective_date,rate_to_usd,source) VALUES($1,'EUR','2026-01-01',1.5,'manual') ON CONFLICT DO NOTHING",
      [company_id]
    );
    await w.q("DELETE FROM ledger_accounts WHERE company_id=$1 AND code='FX-REVALUATION'", [company_id]);
    await ledgerOf(w, "FX-REVALUATION", "Income", { deleted_at: "2026-01-01" });
    const count = async () => (await w.q("SELECT id FROM vouchers WHERE company_id=$1", [company_id])).length;
    const before = await count();
    await expect(
      inTx((tx) => refreshFactoryWalletRevaluationsTx(tx, { companyId: company_id, actor: actorOf(w) }))
    ).rejects.toThrow(/account/i);
    expect(await count()).toBe(before);
  });
});

it("a supplier payment in EUR without a stored rate is listed as unresolved", async () => {
  await withFactoryWorld(async (w) => {
    const c = await container(w);
    const cash = await ledgerOf(w, "TILL", "Cash");
    await asStoredEvidence(w, async () => {
      const voucher = await voucherOf(w, [[cash, "0", "30"]], { currency: "EUR", total_amount: "30" });
      const paid = { voucher_id: voucher, factory_supplier_id: c.supplier, debit_amount: "30", credit_amount: "0" };
      await c.insert("voucher_entries", paid);
    });
    const report = await getRawMaterialReconciliation(w.companyId);
    expect(report.unresolvedFxRows).toContainEqual(
      expect.objectContaining({
        supplierId: c.supplier,
        currencyCode: "EUR",
        source: "voucher_payment",
        nativeAmount: 30,
      })
    );
  });
});
