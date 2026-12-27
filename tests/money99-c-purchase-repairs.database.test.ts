/** Tracking details of a container on the way, repairing purchase vouchers of a standalone company, and freight paid by the company itself. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import {
  containerTrackingRevision,
  loadContainerTrackingTx,
  updateContainerTrackingMetadataTx,
  type ContainerTrackingPatch,
} from "../server/services/containers/containerTrackingMetadataTx";
import { repairStandalonePurchaseOrderAccounting } from "../server/services/containers/accounting/standalone-po-repair";
import { storage } from "../server/storage";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { containerWorld, tenBales, type ContainerWorld } from "./helpers/money99CContainer";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld, c: ContainerWorld) => Promise<T>) =>
  withFactoryWorld(async (w) => work(w, await containerWorld(w)));

describe("tracking details of a container", () => {
  const load = (w: FactoryWorld, containerId: number) =>
    db.transaction((tx) => loadContainerTrackingTx(tx, { companyId: w.companyId, containerId }));
  const update = (w: FactoryWorld, containerId: number, expectedRevision: string, patch: ContainerTrackingPatch) =>
    db.transaction((tx) =>
      updateContainerTrackingMetadataTx(tx, {
        actorUserId: w.userId,
        companyId: w.companyId,
        containerId,
        expectedRevision,
        idempotencyKey: "tracking-1",
        patch,
      })
    );

  it("are changed once, against the version that was read, and the change is audited", () =>
    erp(async (w, c) => {
      const containerId = await c.container("TRK");
      const before = await load(w, containerId);
      const revision = containerTrackingRevision(before);
      const patch = { eta: "2026-02-28", transporter: "Road Haulage", numberPlate: "KBA 1" };
      const after = await update(w, containerId, revision, patch);
      expect(after).toMatchObject({ ...patch, status: "OTW" });
      expect(containerTrackingRevision(after)).not.toBe(revision);
      const [audit] = await w.q<{ changes: Record<string, unknown> }>(
        "SELECT changes FROM audit_log WHERE company_id=$1 AND table_name='containers' AND record_identifier='tracking-1'",
        [w.companyId]
      );
      expect(audit.changes).toMatchObject({ transporter: { old: null, new: "Road Haulage" } });
      await expect(update(w, containerId, revision, { eta: "2026-03-01" })).rejects.toThrow("revision changed");
      await expect(update(w, containerId, containerTrackingRevision(after), patch)).rejects.toThrow("already matches");
      expect((await load(w, containerId)).eta).toBe("2026-02-28");
    }));

  it.each<[string, ContainerTrackingPatch, string]>([
    ["no field at all", {}, "Invalid tracking patch"],
    ["a day that does not exist", { eta: "2026-02-30" }, "Invalid tracking date"],
    ["a date written another way", { borderDate: "28/02/2026" }, "Invalid tracking date"],
    ["surrounding spaces", { transporter: " Haulage" }, "Invalid tracking value"],
    ["a line break", { trackingLocation: "Dar\nes Salaam" }, "Invalid tracking value"],
    ["a plate longer than forty characters", { numberPlate: "K".repeat(41) }, "Tracking value too long"],
    ["a transporter longer than a hundred characters", { transporter: "K".repeat(101) }, "Tracking value too long"],
    ["a place longer than 120 characters", { trackingLocation: "K".repeat(121) }, "Tracking value too long"],
  ])("are not changed by %s", (_label, patch, message) =>
    erp(async (w, c) => {
      const containerId = await c.container("TRK");
      const before = await load(w, containerId);
      await expect(update(w, containerId, containerTrackingRevision(before), patch)).rejects.toThrow(message);
      expect(await load(w, containerId)).toEqual(before);
    })
  );

  it("are read only once the container is offloaded, and unknown to another company", () =>
    erp(async (w, c) => {
      const containerId = await c.container("TRK", { status: "OFFLOADED", offload_date: "2026-01-15" });
      const revision = containerTrackingRevision(await load(w, containerId));
      await expect(update(w, containerId, revision, { eta: "2026-02-28" })).rejects.toThrow("read only");
      await expect(
        db.transaction((tx) => loadContainerTrackingTx(tx, { companyId: w.companyId + 1, containerId }))
      ).rejects.toThrow("Container unavailable");
    }));
});

const purchaseVoucher = async (
  w: FactoryWorld,
  c: ContainerWorld,
  poId: number,
  entries: Array<Record<string, unknown>>,
  total = 600
) => {
  const id = await c.insert("vouchers", {
    company_id: w.companyId,
    voucher_number: `${w.tag}PV${poId}`,
    voucher_type: "Purchase",
    voucher_date: "2026-01-02",
    total_amount: total,
  });
  for (const entry of entries)
    await c.insert("voucher_entries", { voucher_id: id, debit_amount: 0, credit_amount: 0, ...entry });
  await w.q("UPDATE purchase_orders SET voucher_id=$1, items_total=600 WHERE id=$2", [id, poId]);
  return id;
};
const legs = (w: FactoryWorld, voucherId: number) =>
  w.q(
    `SELECT ledger_account_id AS account, supplier_id AS supplier, debit_amount::float8 AS debit, credit_amount::float8 AS credit
       FROM voucher_entries WHERE voucher_id=$1 ORDER BY debit_amount DESC, id`,
    [voucherId]
  );

describe("repairing the purchase vouchers of a company without a parent", () => {
  const standalone = (w: FactoryWorld) =>
    w.q("UPDATE system_settings SET value='0' WHERE key='parentCompanyId' AND value=$1", [String(w.companyId)]);

  it("rebuilds one purchase debit and one supplier credit, and creates Purchases when it is missing", () =>
    erp(async (w, c) => {
      await standalone(w);
      await w.q("UPDATE ledger_accounts SET code='OLD-PURCHASES' WHERE id=$1", [c.purchases]);
      const onlyCredits = await tenBales(c, "ONE");
      const split = await purchaseVoucher(w, c, onlyCredits.poId, [
        { ledger_account_id: c.cash, credit_amount: 400 },
        { ledger_account_id: c.cash, credit_amount: 200 },
      ]);
      const onlyDebit = await tenBales(c, "TWO");
      const debit = await purchaseVoucher(w, c, onlyDebit.poId, [{ ledger_account_id: c.cash, debit_amount: 600 }]);
      const summary = await repairStandalonePurchaseOrderAccounting(w.companyId);
      expect(summary).toMatchObject({
        handled: true,
        scannedPOs: 2,
        repairedStandaloneSupplierVouchers: 2,
        skipped: [],
        errors: [],
      });
      const purchases = await w.one("SELECT id FROM ledger_accounts WHERE company_id=$1 AND code='PURCHASES'", [
        w.companyId,
      ]);
      const repaired = [
        { account: purchases, supplier: null, debit: 600, credit: 0 },
        { account: null, supplier: c.supplier, debit: 0, credit: 600 },
      ];
      expect(await legs(w, split)).toEqual(repaired);
      expect(await legs(w, debit)).toEqual(repaired);
      expect(await repairStandalonePurchaseOrderAccounting(w.companyId)).toMatchObject({
        repairedStandaloneSupplierVouchers: 0,
      });
    }));

  it("leaves orders alone that it cannot or must not repair, and says why", () =>
    erp(async (w, c) => {
      await standalone(w);
      const orders: Record<string, number> = {};
      const order = async (name: string, more: Record<string, unknown> = {}) => {
        const containerId = await c.container(name);
        orders[name] = await c.order(containerId, { po_number: `${w.tag}-${name}`, ...more });
        return orders[name];
      };
      await order("NOVOUCHER", { items_total: 600 });
      const own = await order("OWN", { freight_paid_by: "own" });
      const ownVoucher = await purchaseVoucher(w, c, own, [{ ledger_account_id: c.cash, credit_amount: 600 }]);
      const zero = await order("ZERO");
      await purchaseVoucher(w, c, zero, []);
      await w.q("UPDATE purchase_orders SET items_total=0 WHERE id=$1", [zero]);
      const closed = await order("CLOSED");
      const closedVoucher = await purchaseVoucher(w, c, closed, [{ ledger_account_id: c.cash, credit_amount: 600 }]);
      await closeBooks(w, "2026-01-31");
      const summary = await repairStandalonePurchaseOrderAccounting(w.companyId);
      expect([...summary.skipped].sort()).toEqual([
        `PO ${w.tag}-NOVOUCHER: no linked voucher; use PO backfill first`,
        `PO ${w.tag}-OWN: own-account freight left unchanged`,
        `PO ${w.tag}-ZERO: total is 0`,
      ]);
      expect(summary.repairedStandaloneSupplierVouchers).toBe(0);
      expect(summary.errors).toEqual([expect.stringContaining(`PO ${w.tag}-CLOSED: `)]);
      const untouched = [{ account: c.cash, supplier: null, debit: 0, credit: 600 }];
      expect(await legs(w, ownVoucher)).toEqual(untouched);
      expect(await legs(w, closedVoucher)).toEqual(untouched);
    }));
});

describe("freight the buying company pays itself", () => {
  it("is credited once to its freight account, and a doubled freight line is removed", () =>
    erp(async (w, c) => {
      const freight = await c.account(`${w.tag}FRT`, "Liability");
      const { poId } = await tenBales(c);
      const voucher = await purchaseVoucher(w, c, poId, [
        { ledger_account_id: c.purchases, debit_amount: 600 },
        { supplier_id: c.supplier, credit_amount: 600 },
        { ledger_account_id: freight, credit_amount: 25 },
        { ledger_account_id: freight, credit_amount: 25 },
      ]);
      await w.q(
        "UPDATE purchase_orders SET freight=40, freight_paid_by='parent', freight_parent_account_id=$1 WHERE id=$2",
        [freight, poId]
      );
      const res = await w.agent.post(`/api/purchase-orders/${poId}/sync-parent-voucher`).send({});
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ found: true, updated: true, amount: "640.00" });
      expect(await legs(w, voucher)).toEqual([
        { account: c.purchases, supplier: null, debit: 640, credit: 0 },
        { account: null, supplier: c.supplier, debit: 0, credit: 600 },
        { account: freight, supplier: null, debit: 0, credit: 40 },
      ]);
    }));

  it("is not synced to a parent the company does not have", () =>
    erp(async (w, c) => {
      const other = await w.one("INSERT INTO companies(code, name) VALUES($1, 'Other') RETURNING id", [`${w.tag}O`]);
      await storage.setParentCompanyId(other);
      const { poId } = await tenBales(c);
      const res = await w.agent.post(`/api/purchase-orders/${poId}/sync-parent-voucher`).send({});
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.message).toContain("no verified parent company");
      expect(await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual([]);
      await storage.setParentCompanyId(w.companyId);
    }));
});
