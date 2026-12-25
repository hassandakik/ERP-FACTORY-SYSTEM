/** Containers, their orders and their offloads: what an edit does when another user, or the database, gets in between. */
import { describe, expect, it, vi } from "vitest";

import { registerCentralContainerOffloadRoute } from "../server/routes/containers/centralContainerOffloadRoute";
import { containerWorld, receivedBales, tenBales } from "./helpers/money99CContainer";
import { routeAlone, whileChanging, whileFailing } from "./helpers/money99aRoute";
import { linesOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies } from "./helpers/routeReplies";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

const receive = (w: FactoryWorld, dutiesAccountId?: number) => ({
  locationId: w.locationId,
  offloadDate: "2026-01-15",
  duties: dutiesAccountId ? "20" : "0",
  ...(dutiesAccountId && { dutiesAccountId }),
  officeCharges: "0",
  transferCharges: "0",
  transportFees: "0",
});

describe("receiving a container", () => {
  it("can be edited, and stays received when the lock cannot be given back", () =>
    erp(async (w) => {
      const c = await containerWorld(w);
      const { containerId } = await tenBales(c);
      const url = `/api/containers/${containerId}/offload`;
      const received = await whileFailing(w, /pg_advisory_unlock/, () => w.agent.post(url).send(receive(w)));
      expect(received.status, received.text).toBe(200);
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });
      const edited = await w.agent.patch(url).send(receive(w));
      expect(edited.body).toMatchObject({ success: true, message: "Container offload updated successfully" });
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });
    }));

  it("books no stock when the database fails", () =>
    erp(async (w) => {
      const c = await containerWorld(w);
      const { containerId } = await tenBales(c);
      const res = await whileFailing(w, /container_offloads/, () =>
        routeAlone(w, registerCentralContainerOffloadRoute)
          .post(`/api/containers/${containerId}/offload`)
          .send(receive(w))
      );
      expect(res.status).toBe(500);
      expect(await c.stock()).toEqual({ quantity: 0, value: 0 });
      expect(await c.status(containerId)).toMatchObject({ status: "OTW" });
    }));

  it("shows a failure of the returned quantities instead of the full quantities", () =>
    erp(async (w) => {
      const c = await containerWorld(w);
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const [offload] = await w.q<{ id: number }>("SELECT id FROM container_offloads WHERE container_id = $1", [
        containerId,
      ]);
      const res = await whileFailing(w, /erp_supplier_return_lines/, () => w.agent.get(`/api/offloads/${offload.id}`));
      expect(res.status).toBe(500);
      expect(res.body.items).toBeUndefined();
    }));
});

describe("suspending an offload", () => {
  it("keeps the two kinds of correction apart and answers a repeated request once", () =>
    erp(async (w) => {
      const c = await containerWorld(w);
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const [{ id }] = await w.q<{ id: number }>("SELECT id FROM container_offloads WHERE container_id = $1", [
        containerId,
      ]);
      const cost = { voucherId: 1, newAmount: "5", expectedRevision: 0, reason: "Wrong duty", allocations: [] };
      const receipt = {
        action: "reverse",
        expectedVersion: 1,
        expectedPostingDate: "2026-01-15",
        reason: "Wrong bale",
      };
      const url = (offload: number) => `/api/offloads/${offload}/toggle-optional`;
      await expectReplies(w, [
        [
          "post",
          url(id),
          { managementCostCorrection: cost, optional: true },
          400,
          "Choose only the dated cost correction.",
        ],
        ["post", url(id), { linkedReceipt: receipt }, 422, "Not a linked receipt"],
        ["post", url(-id), { linkedReceipt: receipt }, 422, "Select the correction, date if required, and a reason"],
      ]);
      vi.stubEnv("LINKED_RECEIPT_CORRECTION_ENABLED", "0");
      await expectReplies(w, [
        ["post", url(-id), { linkedReceipt: receipt }, 409, "Linked receipt corrections have not been activated"],
      ]);
      vi.unstubAllEnvs();
      const suspend = () => w.agent.post(url(id)).send({ optional: true, clientRequestId: `${w.tag}-1` });
      expect((await suspend()).body).toMatchObject({ optional: true, replayed: false });
      expect((await suspend()).body).toMatchObject({ optional: true, replayed: true });
      expect(await c.stock()).toMatchObject({ quantity: 0 });
    }));
});

describe("a purchase order", () => {
  it("moved to another container while it is edited is not changed", () =>
    erp(async (w) => {
      const c = await containerWorld(w);
      const { poId } = await tenBales(c);
      const elsewhere = await c.container("ELSE");
      const lines = await w.q("SELECT quantity::float8 AS quantity FROM po_line_items WHERE po_id = $1", [poId]);
      const moved: [string, unknown[]] = [
        "UPDATE purchase_orders SET container_id = $1 WHERE id = $2",
        [elsewhere, poId],
      ];
      const items = [{ stockItemId: c.item, quantity: 4, rate: 60 }];
      const res = await whileChanging(w, /from "containers".* for update/, moved, () =>
        w.agent.patch(`/api/purchase-orders/${poId}`).send({ items })
      );
      expect([res.status, res.body.message]).toEqual([
        409,
        "Purchase order changed concurrently. Reload and try again.",
      ]);
      expect(await w.q("SELECT quantity::float8 AS quantity FROM po_line_items WHERE po_id = $1", [poId])).toEqual(
        lines
      );
    }));

  it("whose voucher cannot be compared is listed as an error of the full comparison", () =>
    erp(async (w) => {
      const { purchase } = await receivedBales(w);
      const before = await linesOf(w, purchase);
      const all = await whileFailing(w, /"voucher_entries"/, () =>
        w.agent.post("/api/containers/sync-all-vouchers").send({})
      );
      expect(all.body.errors).toHaveLength(1);
      expect(await linesOf(w, purchase)).toEqual(before);
    }));
});

describe("charge vouchers left behind by a reversed offload", () => {
  it("are listed, then retired, only for containers still on the way", () =>
    erp(async (w) => {
      const c = await containerWorld(w);
      const { containerId } = await tenBales(c);
      const [{ container_number }] = await w.q<{ container_number: string }>(
        "SELECT container_number FROM containers WHERE id = $1",
        [containerId]
      );
      const voucher = await c.insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `DUTY-${container_number}-1`,
        voucher_type: "Payment",
        voucher_date: "2026-01-15",
        total_amount: "20",
        currency: "USD",
      });
      const fixed = await w.agent.post("/api/admin/fix-orphaned-charge-vouchers").send({});
      expect(fixed.status, fixed.text).toBe(200);
      expect(fixed.body.deletedVouchers).toEqual([
        { voucherId: voucher, voucherNumber: `DUTY-${container_number}-1`, containerNumber: container_number },
      ]);
      expect(await w.q("SELECT deleted_at IS NOT NULL AS retired FROM vouchers WHERE id = $1", [voucher])).toEqual([
        { retired: true },
      ]);
      const again = await w.agent.post("/api/admin/fix-orphaned-charge-vouchers").send({});
      expect(again.body.deletedVouchers).toEqual([]);
    }));
});
