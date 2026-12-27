/** Factory screens: which bucket a bale is counted in, what a list shows, and what an unknown record answers. */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";

import { captureRecalcSnapshot } from "../server/services/factory/raw-stock/recalc/_helpers";
import { rowInserter } from "./helpers/insertRow";
import { whileChanging } from "./helpers/money99aRoute";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";

function factoryRows(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  let serial = 0;
  const bale = (more: Record<string, unknown> = {}) => {
    serial += 1;
    return insert("factory_bales", {
      company_id: w.companyId,
      bale_code: `${w.tag}B${serial}`,
      reference_number: `${w.tag}R${serial}`,
      article_code: `${w.tag}A`,
      product_name: "Shirts",
      weight_kg: "50",
      cost_per_kg: "1",
      total_cost: "50",
      status: "IN_STOCK",
      ...more,
    });
  };
  const order = async (status: string, baleId: number) => {
    const customer = await insert("customers", {
      company_id: w.companyId,
      code: `${w.tag}${status}`,
      legal_name: "Buyer",
    });
    const id = await insert("customer_orders", {
      company_id: w.companyId,
      customer_id: customer,
      order_date: DAY,
      status,
    });
    await insert("customer_order_bales", {
      order_id: id,
      bale_id: baleId,
      bale_reference: "R",
      location_id: w.locationId,
      weight: "50",
      price_used: "10",
    });
    return id;
  };
  return { insert, bale, order };
}

describe("the bale ledger", () => {
  it("counts a bale as sold once its order is finalized, and skips a bale of no known state", () =>
    withFactoryWorld(async (w) => {
      const f = factoryRows(w);
      const free = await f.bale();
      const sold = await f.bale();
      await f.order("FINALIZED", sold);
      await f.bale({ status: "DELETED" });
      const ids = async (section: string) => {
        const { baleDetails } = await ok(w, "get", `/api/factory/bale-ledger/details?section=${section}`);
        return baleDetails.map((row: { id: number }) => row.id);
      };
      expect(await ids("currentStock")).toEqual([free]);
      expect(await ids("sold")).toEqual([sold]);
      await f.bale({ product_name: "Trousers", article_code: `${w.tag}T` });
      const ledger = await ok(w, "get", "/api/factory/bale-ledger");
      expect(ledger.currentStock.map((row: { productName: string }) => row.productName)).toEqual([
        "Shirts",
        "Trousers",
      ]);
    }));
});

describe("stock promised to customers", () => {
  it("shows the bales in stock now when they are asked for", () =>
    withFactoryWorld(async (w) => {
      const f = factoryRows(w);
      await f.bale();
      await f.bale();
      const page = (more: string) => ok(w, "get", `/api/factory/v5/stock-allocation?page=1&limit=25${more}`);
      const { rows } = await page("&includeCurrentStock=1");
      expect(rows).toEqual([expect.objectContaining({ articleCode: `${w.tag}A`, currentStock: 2 })]);
      expect((await page("")).rows[0]).not.toHaveProperty("currentStock");
    }));

  it("answers an unknown code, plan or container without writing", () =>
    withFactoryWorld(async (w) => {
      const plan = await rowInserter(w.one)("factory_container_plans", {
        company_id: w.companyId,
        name: "May",
        capacity_bales: 10,
      });
      const base = `/api/factory/v5/container-plans/${plan}`;
      const containers = `${base}/containers/${MISSING_ID}`;
      expect(await ok(w, "get", `${base}/bale-scan?code=NOPE`)).toEqual({ found: false, code: "NOPE", bale: null });
      await expectReplies(w, [
        ["delete", `/api/factory/v5/container-plans/${plan}/containers/0/allocations/1`, null, 400],
        [
          "delete",
          `/api/factory/v5/container-plans/${MISSING_ID}/containers/1/allocations/1`,
          null,
          404,
          "Container plan not found",
        ],
        ["post", `${containers}/documents`, { documentType: "OTHER", title: "Bill", issuedOn: "May" }, 400],
        [
          "post",
          `${containers}/documents`,
          { documentType: "OTHER", title: "Bill" },
          404,
          "Container not found in this plan",
        ],
        ["delete", `${containers}/documents/0`, null, 400],
      ]);
      expect(
        await w.q("SELECT id FROM factory_container_plan_containers WHERE company_id = $1", [w.companyId])
      ).toEqual([]);
    }));

  it("does not load a bale that was lost while it was being scanned", () =>
    withFactoryWorld(async (w) => {
      const f = factoryRows(w);
      const bale = await f.bale();
      const load = await f.insert("factory_v3_loads", {
        company_id: w.companyId,
        proforma_id: MISSING_ID,
        load_name: "L1",
        expected_load_date: DAY,
        status: "loading",
      });
      const lost = ["UPDATE factory_bales SET status = 'LOST' WHERE id = $1", [bale]] as const;
      const res = await whileChanging(w, /from "factory_bales".* for update/s, [lost[0], [...lost[1]]], () =>
        w.agent.post(`/api/factory/v3/loads/${load}/bales`).send({ scanCode: `${w.tag}R1`, bypass: true })
      );
      expect([res.status, res.body.message]).toEqual([
        409,
        "Bale status changed or is lost; please check the REF again.",
      ]);
      expect(await w.q("SELECT id FROM factory_v3_load_bales WHERE load_id = $1", [load])).toEqual([]);
    }));
});

describe("a worker's statistics", () => {
  it("estimate the earnings by the way the worker is paid", () =>
    withFactoryWorld(async (w) => {
      const f = factoryRows(w);
      const earned: Record<string, unknown> = {};
      for (const [salary_type, rate] of [
        ["Per Bale", { per_bale_rate: "3" }],
        ["Per KG", { per_kg_rate: "0.2" }],
        ["Monthly", { base_salary: "400" }],
      ] as const) {
        const worker = await f.insert("factory_workers", {
          company_id: w.companyId,
          full_name: salary_type,
          salary_type,
          ...rate,
        });
        await f.bale({ finalized_by: worker });
        await f.bale({ finalized_by: worker });
        earned[salary_type] = Number((await ok(w, "get", `/api/factory/workers/${worker}/stats`)).estimatedEarnings);
      }
      expect(earned).toEqual({ "Per Bale": 6, "Per KG": 20, Monthly: 400 });
    }));
});

describe("a snapshot taken before a cost recalculation", () => {
  it("holds every batch and bale it may change, and nothing for no container", () =>
    withFactoryWorld(async (w) => {
      const f = factoryRows(w);
      expect(await captureRecalcSnapshot(w.companyId, [])).toMatchObject({ containers: [], bales: [], suppliers: [] });
      const supplier = await f.insert("factory_suppliers", { company_id: w.companyId, name: "Goods" });
      const container = await f.insert("factory_containers", {
        company_id: w.companyId,
        container_number: "C1",
        supplier_id: supplier,
        status: "OFFLOADED",
      });
      const batch = await f.insert("factory_mix_batches", {
        company_id: w.companyId,
        batch_code: "M1",
        status: "OPEN",
      });
      await f.insert("factory_mix_batch_sources", {
        mix_batch_id: batch,
        container_id: container,
        supplier_id: supplier,
        weight_kg: "100",
      });
      const bale = await f.bale({ mix_batch_id: batch });
      expect(await captureRecalcSnapshot(w.companyId, [container])).toMatchObject({
        containers: [{ id: container }],
        mixBatches: [{ id: batch }],
        bales: [{ id: bale }],
      });
    }));
});

describe("shipping papers", () => {
  it("are listed with a file that opens apart from one that is broken", () =>
    withFactoryWorld(async (w) => {
      const f = factoryRows(w);
      const row = await f.insert("factory_shipping_container_rows", {
        company_id: w.companyId,
        customer_order_id: await f.order("LOADING", await f.bale()),
        order_date: DAY,
      });
      const paper = (display_name: string, original_name: string) =>
        f.insert("factory_shipping_container_documents", {
          company_id: w.companyId,
          scr_id: row,
          display_name,
          file_name: "bill.pdf",
          original_name,
          file_url: "/x",
          file_data: "QQ==",
        });
      const good = await paper("Bill", "bill.pdf");
      const broken = await paper(" ", " ");
      const docs = await ok(w, "get", `/api/factory/shipping-container-rows/${row}/documents`);
      const shown = docs.map((doc: { id: number; isGhost: boolean; displayName: string }) => [
        doc.id,
        doc.isGhost,
        doc.displayName,
      ]);
      expect(shown).toHaveLength(2);
      expect(shown).toEqual(
        expect.arrayContaining([
          [good, false, "Bill"],
          [broken, true, "Broken record"],
        ])
      );
    }));

  it("are kept in the database when the disk copy cannot be written", () =>
    withFactoryWorld(async (w) => {
      const f = factoryRows(w);
      const row = await f.insert("factory_shipping_container_rows", {
        company_id: w.companyId,
        customer_order_id: await f.order("LOADING", await f.bale()),
        order_date: DAY,
      });
      const disk = vi.spyOn(fs, "writeFileSync").mockImplementation(() => {
        throw new Error("disk full");
      });
      try {
        const res = await w.agent
          .post(`/api/factory/shipping-container-rows/${row}/documents`)
          .field("displayName", "Bill")
          .attach("file", Buffer.from("paper"), { filename: "bill.pdf", contentType: "application/pdf" });
        expect(res.status, res.text).toBeLessThan(300);
      } finally {
        disk.mockRestore();
      }
      const stored = await w.q("SELECT file_data FROM factory_shipping_container_documents WHERE scr_id = $1", [row]);
      expect(stored).toEqual([{ file_data: Buffer.from("paper").toString("base64") }]);
    }));
});
