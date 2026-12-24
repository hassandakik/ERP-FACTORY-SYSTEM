/** Charges added after offloading by older versions: their lost links, missing vouchers and unknown supplier rate. */
import { describe, expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function offloaded(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const own = { company_id: w.companyId };
  const supplier = await insert("factory_suppliers", {
    ...own,
    name: `${w.tag} Mill`,
    current_raw_material_cost_per_kg_usd: 2,
  });
  const container = await insert("factory_containers", {
    ...own,
    container_number: `${w.tag}C`,
    supplier_id: supplier,
    fx_rate_confirmed: true,
    rate_per_kg: 2,
    rate_per_kg_usd: 2,
    total_kg: 100,
    actual_received_kg: 100,
    status: "OFFLOADED",
    arrival_date: "2026-06-08",
    final_payable_amount: 200,
    final_payable_amount_usd: 200,
  });
  await insert("factory_raw_stock", {
    ...own,
    container_id: container,
    received_kg: 100,
    cost_per_kg: 2,
    cost_per_kg_usd: 2,
  });
  const ledger = await insert("ledger_accounts", {
    ...own,
    code: `${w.tag}CHG`,
    name: "Offload charges",
    account_type: "Expense",
    opening_balance: 0,
    opening_balance_side: "Dr",
  });
  /** A charge saved without any voucher, as the first version of the screen did. */
  const charge = (over: Record<string, unknown> = {}) =>
    insert("factory_offload_additional_charges", {
      ...own,
      container_id: container,
      description: "Forklift",
      amount: 20,
      created_at: "2030-01-01",
      ...over,
    });
  const url = `/api/factory/containers/${container}/post-offload-charges`;
  const edit = (id: number, body: Record<string, unknown> = {}) =>
    w.agent.patch(`${url}/${id}`).send({
      txDate: "2026-06-11",
      description: "Forklift",
      amount: "20",
      ledgerAccountId: ledger,
      legacyBaselineRate: "2",
      ...body,
    });
  const rebuild = (id: number, body: Record<string, unknown> = {}) =>
    w.agent.patch(`${url}/${id}/legacy-rebuild`).send({ legacyBaselineRate: "1.5", ...body });
  const create = async () => {
    const charges = [{ description: "Forklift", amount: "20", ledgerAccountId: ledger }];
    const res = await w.agent.post(url).send({ txDate: "2026-06-10", charges });
    if (res.status >= 300) throw new Error(res.text);
    return w.one("SELECT id FROM factory_offload_additional_charges WHERE container_id=$1", [container]);
  };
  return { container, charge, create, edit, rebuild };
}

const linkOf = async (w: FactoryWorld, charge: number) =>
  (
    await w.q<{ voucher_id: number | null; before: number | null; after: number | null; version: number }>(
      `SELECT voucher_id,supplier_locked_rate_before::float AS before,supplier_locked_rate_after::float AS after,version
         FROM factory_offload_additional_charges WHERE id=$1`,
      [charge]
    )
  )[0];

describe("an old charge that lost its voucher link", () => {
  it("cannot be edited when it never had a voucher", () =>
    withFactoryWorld(async (w) => {
      const { charge, edit } = await offloaded(w);
      const id = await charge();
      const res = await edit(id, { amount: "35" });
      expect([res.status, res.body.message]).toEqual([
        500,
        `Charge #${id} has missing historical voucher/daybook links. Reconcile the original records before editing or undoing it.`,
      ]);
      expect(await w.q("SELECT amount::float FROM factory_offload_additional_charges WHERE id=$1", [id])).toEqual([
        { amount: 20 },
      ]);
    }));

  it("finds its own voucher again, and asks for a review when two could be meant", () =>
    withFactoryWorld(async (w) => {
      const { edit, create } = await offloaded(w);
      const id = await create();
      const { voucher_id } = await linkOf(w, id);
      const forget = () => w.q("UPDATE factory_offload_additional_charges SET voucher_id=NULL WHERE id=$1", [id]);
      await forget();
      expect((await edit(id, { amount: "40" })).status).toBe(200);
      expect((await linkOf(w, id)).voucher_id).toBe(voucher_id);
      expect(await w.q("SELECT total_amount::float AS total FROM vouchers WHERE id=$1", [voucher_id])).toEqual([
        { total: 40 },
      ]);

      await forget();
      await w.q(
        `INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount,source_module)
         SELECT company_id,voucher_number||'9',voucher_type,voucher_date,total_amount,source_module FROM vouchers WHERE id=$1`,
        [voucher_id]
      );
      const unsure = await edit(id, { amount: "50" });
      expect([unsure.status, unsure.body.message]).toEqual([
        500,
        expect.stringMatching(/^Multiple vouchers matched charge \d+ .* manual review required before edit\/undo\.$/),
      ]);
    }));
});

describe("rebuilding the supplier rate of an old charge", () => {
  it("adds the charge for the kilos still in stock to the given rate, once", () =>
    withFactoryWorld(async (w) => {
      const { charge, rebuild } = await offloaded(w);
      const id = await charge();
      expect((await rebuild(id, { legacyBaselineRate: "0" })).body.message).toBe(
        "legacyBaselineRate is required and must be > 0"
      );
      const stale = await rebuild(id, { expectedVersion: 9 });
      expect([stale.status, stale.body.message]).toEqual([
        409,
        "Charge was modified by another request — please retry",
      ]);
      const gone = await rebuild(2_000_000_000);
      expect([gone.status, gone.body.message]).toEqual([500, "Charge not found or already undone"]);

      const res = await rebuild(id);
      expect(res.status, res.text).toBe(200);
      // 1.5 USD plus 20 USD over the 100 kg on hand.
      expect(await linkOf(w, id)).toMatchObject({ before: 1.5, after: 1.7, version: 2 });
      const again = await rebuild(id);
      expect(again.body.message).toBe(
        "This charge already has a supplier-rate snapshot. Use Edit instead of Legacy Rebuild."
      );
    }));

  it("is refused after a later charge of the supplier or without a supplier", () =>
    withFactoryWorld(async (w) => {
      const { charge, rebuild, container } = await offloaded(w);
      const id = await charge();
      const later = await charge({ created_at: "2030-02-01" });
      const refused = await rebuild(id);
      expect([refused.status, refused.body.message]).toEqual([
        500,
        expect.stringContaining("Newer supplier cost events exist (a later post-offload charge for this supplier)."),
      ]);
      await w.q("UPDATE factory_containers SET supplier_id=NULL WHERE id=$1", [container]);
      expect((await rebuild(later)).body.message).toBe("Container has no supplier — cannot rebuild supplier rate");
      expect(await linkOf(w, id)).toMatchObject({ before: null, after: null, version: 1 });
    }));
});
