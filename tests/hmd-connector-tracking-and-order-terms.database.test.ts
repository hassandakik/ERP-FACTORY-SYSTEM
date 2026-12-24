/**
 * Transport details and purchase order terms changed through the HMD
 * connector: what the plan shows, what applying it writes, and the requests
 * that are refused before anything is locked for approval.
 */
import { describe, expect, it } from "vitest";

import { numberPlan, trackingPlan } from "../server/services/hmdConnector/businessTransit";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function order(w: FactoryWorld, number: string) {
  const insert = rowInserter(w.one);
  const supplierId = await insert("suppliers", {
    company_id: w.companyId,
    code: `S${number}`,
    legal_name: "Mill",
    email: "mill@test.invalid",
  });
  const containerId = await insert("containers", {
    company_id: w.companyId,
    container_number: number,
    supplier_id: supplierId,
    import_date: "2026-05-01",
    items_total: "100.00",
    grand_total: "110.00",
  });
  const orderId = await insert("purchase_orders", {
    company_id: w.companyId,
    container_id: containerId,
    supplier_id: supplierId,
    po_number: `PO-${number}`,
    items_total: "100.00",
    freight: "10.00",
    freight_paid_by: "supplier",
  });
  return { containerId, orderId, containerNumber: number, supplierId };
}

const refused = async (work: Promise<unknown>) => expect(work).rejects.toMatchObject({ code: "approval_conflict" });

describe("container transport details", () => {
  it("shows and saves the changed fields of several containers in id order", async () => {
    await withFactoryWorld(async (w) => {
      const first = await order(w, "TRKU1111111");
      const second = await order(w, "TRKU2222222");
      const plan = await trackingPlan(w.client, w.userId, w.companyId, {
        rows: [
          { containerId: second.containerId, containerNumber: second.containerNumber, freightStatus: "Pending" },
          {
            containerId: first.containerId,
            containerNumber: first.containerNumber,
            eta: "2026-06-01",
            docReceived: true,
            transporter: "Falcon",
          },
        ],
      });
      expect(plan.summary.rows.map((row) => row.containerNumber)).toEqual(["TRKU1111111", "TRKU2222222"]);
      expect(plan.summary.rows[0].changes).toMatchObject({
        eta: { old: null, new: "2026-06-01" },
        docReceived: { new: true },
        transporter: { old: null, new: "Falcon" },
      });
      expect(await plan.apply()).toBe(`tracking-${w.companyId}-${first.containerId}-2`);
      const rows = await w.q(
        "SELECT eta::text, eta_source, doc_received, transporter, freight_status FROM containers WHERE company_id = $1 ORDER BY id",
        [w.companyId]
      );
      expect(rows).toEqual([
        expect.objectContaining({ eta: "2026-06-01", eta_source: "manual", doc_received: true, transporter: "Falcon" }),
        expect.objectContaining({ eta: null, freight_status: "Pending" }),
      ]);
      const [{ audits }] = await w.q(
        "SELECT count(*)::int AS audits FROM audit_log WHERE company_id = $1 AND table_name = 'containers'",
        [w.companyId]
      );
      expect(audits).toBe(2);
    });
  });

  it("refuses a repeated or unknown container and any value it would not store as given", async () => {
    await withFactoryWorld(async (w) => {
      const c = await order(w, "TRKU3333333");
      const row = { containerId: c.containerId, containerNumber: c.containerNumber };
      const plan = (input: Parameters<typeof trackingPlan>[3]) => trackingPlan(w.client, w.userId, w.companyId, input);
      await refused(plan({ rows: [{ ...row, agent: "A" }], agent: "B" }));
      await refused(
        plan({
          rows: [
            { ...row, agent: "A" },
            { ...row, agent: "B" },
          ],
        })
      );
      await refused(plan({ ...row, containerNumber: "", agent: "A" }));
      await refused(plan({ ...row, containerNumber: "OTHER", agent: "A" }));
      await refused(plan({ ...row, eta: "2026-02-30" }));
      await refused(plan({ ...row, borderDate: "1 June" }));
      await refused(plan({ ...row, transportFee: "12.345" }));
      await refused(plan({ ...row, freightStatus: "Maybe" }));
      await refused(plan(row));
      await w.q("UPDATE containers SET agent = 'Same' WHERE id = $1", [c.containerId]);
      await refused(plan({ ...row, agent: "Same" }));
      const single = await plan({ ...row, transportFee: "12.50", shopName: "Central" });
      expect(Object.keys(single.summary.rows[0].changes).sort()).toEqual(["shopName", "transportFee"]);
      // Received in the meantime: the approved plan no longer applies.
      await w.q("UPDATE containers SET status = 'OFFLOADED' WHERE id = $1", [c.containerId]);
      await refused(single.apply());
    });
  });
});

describe("purchase order terms", () => {
  it("renumbers an order without touching its charges", async () => {
    await withFactoryWorld(async (w) => {
      const c = await order(w, "PONU1111111");
      const plan = await numberPlan(w.client, w.userId, w.companyId, { purchaseOrderId: c.orderId, poNumber: "PO/77" });
      expect(plan.summary).toMatchObject({
        voucher: null,
        changes: { poNumber: { old: "PO-PONU1111111", new: "PO/77" } },
        total: "110.00",
        lineCount: 0,
      });
      expect(await plan.apply()).toBe(`po-edit-${w.companyId}-${c.orderId}`);
      expect(await w.q("SELECT po_number, freight::text FROM purchase_orders WHERE id = $1", [c.orderId])).toEqual([
        { po_number: "PO/77", freight: "10.00" },
      ]);
    });
  });

  it("changes the charges of an order that has no voucher and carries them to the container", async () => {
    await withFactoryWorld(async (w) => {
      const c = await order(w, "PONU2222222");
      const plan = await numberPlan(w.client, w.userId, w.companyId, { purchaseOrderId: c.orderId, freight: "25" });
      expect(plan.summary).toMatchObject({ changes: { freight: { old: "10.00", new: "25" } }, total: "125.00" });
      await plan.apply();
      expect(await w.q("SELECT freight::text, charges_edited FROM purchase_orders WHERE id = $1", [c.orderId])).toEqual(
        [{ freight: "25.00", charges_edited: true }]
      );
      expect(await w.q("SELECT grand_total::text FROM containers WHERE id = $1", [c.containerId])).toEqual([
        { grand_total: "125.00" },
      ]);
      expect(
        await w.q("SELECT charge_type, amount::text FROM container_charges WHERE container_id = $1", [c.containerId])
      ).toEqual([{ charge_type: expect.stringMatching(/freight/i), amount: "25.00" }]);
    });
  });

  it("refuses orders and terms that cannot be changed this way", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const c = await order(w, "PONU3333333");
      const taken = await order(w, "PONU4444444");
      const plan = (input: Parameters<typeof numberPlan>[3]) => numberPlan(w.client, w.userId, w.companyId, input);
      const purchaseOrderId = c.orderId;
      await refused(plan({ purchaseOrderId: c.orderId + 9999, freight: "1" }));
      await refused(plan({ purchaseOrderId, poNumber: "two words" }));
      await refused(plan({ purchaseOrderId, poNumber: "po-ponu4444444" }));
      await refused(plan({ purchaseOrderId, freight: "-1" }));
      await refused(plan({ purchaseOrderId, freight: "10.00" }));
      await refused(plan({ purchaseOrderId, discount: "500" }));
      for (const amount of ["4.00", "6.00"]) {
        await insert("container_charges", { container_id: c.containerId, charge_type: "freight", amount });
      }
      await refused(plan({ purchaseOrderId, freight: "11" }));
      await w.q("UPDATE purchase_orders SET freight_paid_by = 'parent' WHERE id = $1", [taken.orderId]);
      await refused(plan({ purchaseOrderId: taken.orderId, freight: "11" }));
      await insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `PO-GIT-${taken.orderId}`,
        voucher_type: "Journal",
        voucher_date: "2026-05-01",
        total_amount: "0",
      });
      await w.q("UPDATE containers SET status = 'OFFLOADED' WHERE id = $1", [c.containerId]);
      await refused(plan({ purchaseOrderId, poNumber: "PO-NEW" }));
    });
  });
});
