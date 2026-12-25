/** Offloading a container, undoing the offload, and suspending it: what is refused and what stock is left with. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { reverseContainerOffloadLifecycleTx } from "../server/services/containers/offload-lifecycle/reverseContainerOffloadLifecycleTx";
import { applyOffloadOptionalToggleTx } from "../server/services/containers/offloadOptionalToggle";
import { containerWorld, DAY, tenBales, type ContainerWorld } from "./helpers/money99CContainer";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld, c: ContainerWorld) => Promise<T>) =>
  withFactoryWorld(async (w) => work(w, await containerWorld(w)));
const offloadIds = async (w: FactoryWorld, containerId: number) =>
  (await w.q<{ id: number }>("SELECT id FROM container_offloads WHERE container_id=$1 ORDER BY id", [containerId])).map(
    (row) => row.id
  );
const bareOffload = (w: FactoryWorld, c: ContainerWorld, containerId: number) =>
  c.insert("container_offloads", {
    container_id: containerId,
    location_id: w.locationId,
    total_bales: 10,
    additional_cost_per_bale: 0,
  });

describe("offloading a container", () => {
  type Refusal = [
    string,
    (w: FactoryWorld, c: ContainerWorld) => Promise<{ id: number; over?: Parameters<ContainerWorld["offload"]>[1] }>,
    number,
    string,
  ];
  const cases: Refusal[] = [
    ["it does not exist", async () => ({ id: 2_147_483_000 }), 404, "CONTAINER_NOT_FOUND"],
    [
      "an edit is asked for before it was offloaded",
      async (_w, c) => ({ id: (await tenBales(c)).containerId, over: { mode: "replace-only" } }),
      409,
      "CONTAINER_NOT_OFFLOADED",
    ],
    [
      "it was cancelled",
      async (_w, c) => ({ id: await c.container("X", { status: "CANCELLED" }) }),
      409,
      "CONTAINER_NOT_OFFLOADABLE",
    ],
    [
      "the destination is not a location of the company",
      async (_w, c) => ({ id: (await tenBales(c)).containerId, over: { locationId: 2_147_483_000 } }),
      400,
      "CONTAINER_OFFLOAD_LOCATION_INVALID",
    ],
    [
      "it has no purchase order",
      async (_w, c) => ({ id: await c.container("X") }),
      400,
      "CONTAINER_OFFLOAD_NO_PURCHASE_ORDERS",
    ],
    [
      "its purchase order has no lines",
      async (_w, c) => {
        const id = await c.container("X");
        await c.order(id);
        return { id };
      },
      400,
      "CONTAINER_OFFLOAD_NO_LINE_ITEMS",
    ],
    [
      "its lines cancel out to no bales",
      async (_w, c) => {
        const { containerId, poId } = await tenBales(c);
        await c.line(poId, -10, 60);
        return { id: containerId };
      },
      400,
      "CONTAINER_OFFLOAD_ZERO_QUANTITY",
    ],
    [
      "it is marked offloaded without an offload record",
      async (_w, c) => {
        const id = await c.container("X", { status: "OFFLOADED", offload_date: DAY });
        await c.line(await c.order(id), 10, 60);
        return { id };
      },
      409,
      "CONTAINER_OFFLOAD_RECORD_MISSING",
    ],
    [
      "it is still on the way but already has an offload record",
      async (w, c) => {
        const { containerId } = await tenBales(c);
        await bareOffload(w, c, containerId);
        return { id: containerId };
      },
      409,
      "CONTAINER_OFFLOAD_STATE_MISMATCH",
    ],
    [
      "it has two offload records",
      async (w, c) => {
        const { containerId } = await tenBales(c);
        await bareOffload(w, c, containerId);
        await bareOffload(w, c, containerId);
        return { id: containerId };
      },
      409,
      "CONTAINER_OFFLOAD_DUPLICATE_RECORDS",
    ],
  ];

  it.each(cases)("is refused when %s, and receives no stock", (_label, prepare, status, code) =>
    erp(async (w, c) => {
      const { id, over } = await prepare(w, c);
      const before = await offloadIds(w, id);
      await expect(c.offload(id, over)).rejects.toMatchObject({ status, code });
      expect(await offloadIds(w, id)).toEqual(before);
      expect(await c.stock()).toEqual({ quantity: 0, value: 0 });
    })
  );
});

describe("undoing an offload", () => {
  const reverse = (w: FactoryWorld, id: number) => w.agent.post(`/api/containers/${id}/reverse-offload`).send({});

  it("only reopens a container whose offload was never recorded", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      await w.q("UPDATE containers SET status='OFFLOADED', offload_date=$1 WHERE id=$2", [DAY, containerId]);
      const res = await reverse(w, containerId);
      expect(res.status, res.text).toBe(200);
      expect(res.body.message).toContain("no offload record to clean up");
      expect(await c.status(containerId)).toEqual({ status: "OTW", date: null });
    }));

  it("takes an old offload without stored lines out of stock from its purchase order lines", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      const { offload } = await c.offload(containerId);
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });
      await w.q("DELETE FROM container_offload_items WHERE offload_id=$1", [offload.id]);
      const res = await reverse(w, containerId);
      expect(res.status, res.text).toBe(200);
      expect(await c.stock()).toEqual({ quantity: 0, value: 0 });
      expect(await offloadIds(w, containerId)).toEqual([]);
      expect(await c.status(containerId)).toEqual({ status: "OTW", date: null });
    }));

  it("replaces an old offload without stored lines without counting its bales twice", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      const first = await c.offload(containerId);
      await w.q("DELETE FROM container_offload_items WHERE offload_id=$1", [first.offload.id]);
      const again = await c.offload(containerId, { mode: "replace-only", offloadDate: "2026-01-16" });
      expect(again.replacedExistingOffload).toBe(true);
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });
      expect(await c.status(containerId)).toEqual({ status: "OFFLOADED", date: "2026-01-16" });
      expect(await offloadIds(w, containerId)).toEqual([again.offload.id]);
    }));

  it("through the shared service undoes exactly the reviewed offload and nothing else", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      const { offload } = await c.offload(containerId);
      const undo = (over: { containerId?: number; offloadId?: number; businessDate?: string } = {}) =>
        db.transaction((tx) =>
          reverseContainerOffloadLifecycleTx(tx, {
            companyId: w.companyId,
            containerId,
            offloadId: offload.id,
            businessDate: DAY,
            actor: { userId: w.userId, username: w.username },
            ...over,
          })
        );
      await expect(undo({ containerId: 2_147_483_000 })).rejects.toMatchObject({ code: "CONTAINER_NOT_FOUND" });
      await expect(undo({ businessDate: "2026-01-14" })).rejects.toMatchObject({ code: "CONTAINER_OFFLOAD_CHANGED" });
      await expect(undo({ offloadId: offload.id + 1 })).rejects.toMatchObject({ code: "CONTAINER_OFFLOAD_CHANGED" });
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });

      const done = await undo();
      expect(done.subLedgerDelta.toFixed(2)).toBe("-600.00");
      expect(await c.stock()).toEqual({ quantity: 0, value: 0 });
      expect(await c.status(containerId)).toEqual({ status: "OTW", date: null });
      await expect(undo()).rejects.toMatchObject({ code: "CONTAINER_NOT_OFFLOADED" });

      const second = await c.offload(containerId);
      await w.q("DELETE FROM container_offload_items WHERE offload_id=$1", [second.offload.id]);
      await expect(undo({ offloadId: second.offload.id })).rejects.toMatchObject({
        code: "CONTAINER_OFFLOAD_VALUE_UNVERIFIED",
      });
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });
    }));
});

describe("suspending and restoring an offload", () => {
  const toggle = (w: FactoryWorld, id: number, optional: boolean) =>
    w.agent.post(`/api/offloads/${id}/toggle-optional`).send({ optional });

  it("moves the bales once, however often the same request arrives", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      const { offload } = await c.offload(containerId);
      for (const replayed of [false, true]) {
        const res = await toggle(w, offload.id, true);
        expect(res.status, res.text).toBe(200);
        expect(res.body).toMatchObject({ optional: true });
        expect([replayed, await c.stock()]).toEqual([replayed, { quantity: 0, value: 0 }]);
      }
      const back = await toggle(w, offload.id, false);
      expect(back.status, back.text).toBe(200);
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });
    }));

  it("is refused for an offload without stored lines and for another company's offload", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      const { offload } = await c.offload(containerId);
      const other = await w.one("INSERT INTO companies(code, name) VALUES($1, 'Other') RETURNING id", [`${w.tag}O`]);
      const attempt = (companyId: number) =>
        db.transaction((tx) => applyOffloadOptionalToggleTx(tx, { companyId, offloadId: offload.id }));
      await expect(attempt(other)).rejects.toMatchObject({ status: 403, code: "COMPANY_ACCESS_DENIED" });
      await w.q("DELETE FROM container_offload_items WHERE offload_id=$1", [offload.id]);
      const res = await toggle(w, offload.id, true);
      expect([res.status, res.body.message]).toEqual([400, "No offload items found — cannot toggle optional status"]);
      expect(await c.stock()).toEqual({ quantity: 10, value: 600 });
    }));
});
