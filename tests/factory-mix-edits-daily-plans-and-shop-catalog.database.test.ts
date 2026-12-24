/**
 * Editing the materials of a mix (what the review warns about, what is applied),
 * the daily production plan of the workers, and the filters of a shop's catalogue.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

const day = "2026-06-10";

async function mixes(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const supplier = await insert("factory_suppliers", {
    company_id: w.companyId,
    name: `${w.tag} Baler`,
    current_raw_material_cost_per_kg_usd: "2",
  });
  const unpriced = await insert("factory_suppliers", { company_id: w.companyId, name: `${w.tag} Unpriced` });
  const container = await insert("factory_containers", {
    company_id: w.companyId,
    container_number: `${w.tag}C`,
    supplier_id: supplier,
    currency_code: "USD",
    fx_rate_to_usd: "1",
    fx_rate_confirmed: true,
    fx_rate_source: "manual",
    rate_per_kg: "2",
    rate_per_kg_usd: "2",
    total_kg: "100",
    actual_received_kg: "100",
    status: "OFFLOADED",
    arrival_date: "2026-05-01",
    final_payable_amount: "200",
    final_payable_amount_usd: "200",
  });
  const stock = await insert("factory_raw_stock", {
    company_id: w.companyId,
    container_id: container,
    received_kg: "100",
    used_kg: "40",
    cost_per_kg: "2",
    cost_per_kg_usd: "2",
  });
  const mix = (code: string, kg: string, cost: string, extra: object = {}) =>
    insert("factory_mix_batches", {
      company_id: w.companyId,
      batch_code: `${w.tag}${code}`,
      batch_number: `${w.tag}${code}`,
      status: "OPEN",
      total_weight_kg: kg,
      used_kg: "0",
      cost_per_kg: cost,
      total_cost: String(Number(kg) * Number(cost)),
      ...extra,
    });
  const source = (mix_batch_id: number, weight_kg: string, extra: object) =>
    insert("factory_mix_batch_sources", { mix_batch_id, weight_kg, cost_per_kg: "2", ...extra });
  return { insert, supplier, unpriced, container, stock, mix, source };
}

describe("editing a mix", () => {
  it("lists every reason why the new materials cannot be used, and changes nothing", () =>
    withFactoryWorld(async (w) => {
      const { supplier, unpriced, container, mix, source } = await mixes(w);
      const upstream = await mix("UP", "30", "2", { used_kg: "5" });
      const done = await mix("DONE", "30", "2", { status: "COMPLETED" });
      const free = await mix("FREE", "30", "0");
      const batch = await mix("MIX", "50", "2", { used_kg: "45" });
      await source(batch, "40", { supplier_id: supplier, container_id: container });
      await source(batch, "10", { source_batch_id: upstream });
      const url = `/api/factory/mix-batches/${batch}`;
      const preview = async (supplierSources: object[], batchSources: object[], extra: object = {}) =>
        ok(w, "patch", url, { sourceEditPreview: true, supplierSources, batchSources, ...extra });

      const same = await preview(
        [{ supplierId: supplier, weightKg: "40" }],
        [{ sourceBatchId: upstream, weightKg: 10 }]
      );
      expect(same).toMatchObject({ changed: false, allowed: true, previewOnly: true, warnings: [] });
      const refused = await preview(
        [
          { supplierId: supplier, weightKg: "1" },
          { supplierId: unpriced, weightKg: "1" },
        ],
        [upstream, done, free, batch, MISSING_ID].map((sourceBatchId) => ({
          sourceBatchId,
          weightKg: sourceBatchId === upstream ? "36" : "1",
        })),
        { sourceEditReason: "short" }
      );
      expect(refused).toMatchObject({ changed: true, allowed: false, estimatedTotalCost: null });
      for (const reason of [
        "An audit reason between 10 and 500 characters",
        "The batch has recorded production/usage",
        "Proposed materials do not cover already-used",
        `Supplier #${unpriced} has no current locked USD rate`,
        "A batch cannot use itself as a source.",
        `Source batch #${MISSING_ID} is unavailable`,
        `Source batch ${w.tag}UP has less used material`,
        `Source batch ${w.tag}UP has insufficient remaining kilograms`,
        `Source batch ${w.tag}FREE has no recorded USD cost`,
        `Source batch ${w.tag}DONE`,
      ])
        expect(refused.warnings.join("\n")).toContain(reason);

      const loose = await mix("LOOSE", "20", "2", { status: "COMPLETED" });
      await source(loose, "10", { container_id: container });
      await source(loose, "10", { container_id: container, supplier_id: supplier, source_batch_id: upstream });
      const unclear = await ok(w, "patch", `/api/factory/mix-batches/${loose}`, {
        sourceEditPreview: true,
        supplierSources: [{ supplierId: supplier, weightKg: "5" }],
        batchSources: [],
        sourceEditReason: "Correct the weights",
      });
      expect(unclear.warnings.join("\n")).toContain("has no supplier attribution");
      expect(unclear.warnings.join("\n")).toContain("conflicting container and source-batch references");
      expect(unclear.warnings.join("\n")).toContain("has been completed or closed");

      const edit = (body: object, status: number, message: string): Reply => ["patch", url, body, status, message];
      const sources = (supplierSources: object[]) => ({ supplierSources, batchSources: [] });
      await expectReplies(w, [
        edit({ name: "n".repeat(501) }, 400, "Batch name is too long."),
        edit({ batchDate: "2026-02-31" }, 400, "Batch date must be a valid YYYY-MM-DD date."),
        edit({ batchDate: "June" }, 400, "Batch date must be a valid YYYY-MM-DD date."),
        edit({ sourceEditPreview: true }, 400, "A source-edit preview requires both source lists."),
        edit({ supplierSources: [] }, 400, "Both supplierSources and batchSources arrays are required"),
        edit(sources([]), 400, "At least one material source is required."),
        edit(sources([{ supplierId: 0, weightKg: "1" }]), 400, "Invalid supplierId."),
        edit(sources([{ supplierId: supplier, weightKg: "0" }]), 400, "Each source weight must be greater than zero."),
        edit(sources([{ supplierId: supplier, weightKg: "1.2345" }]), 400, "at most 3 decimal places"),
        edit(
          sources([
            { supplierId: supplier, weightKg: "1" },
            { supplierId: supplier, weightKg: "2" },
          ]),
          400,
          "Duplicate supplierId is not allowed"
        ),
        edit(sources([{ supplierId: supplier, weightKg: "3" }]), 409, "Review the proposed source changes"),
        ["patch", `/api/factory/mix-batches/${MISSING_ID}`, { name: "x" }, 404, "Mix batch not found"],
        [
          "patch",
          `/api/factory/mix-batches/${MISSING_ID}`,
          sources([{ supplierId: supplier, weightKg: "3" }]),
          404,
          "Mix batch not found",
        ],
      ]);
      expect(await ok(w, "patch", url, {})).toMatchObject({ id: batch, name: null });
      expect(await ok(w, "patch", url, { name: " Summer ", notes: " soft ", batchDate: day })).toMatchObject({
        name: "Summer",
        notes: "soft",
        batchDate: day,
        totalWeightKg: "50.000",
      });
      expect(await ok(w, "patch", url, { name: "", notes: null, batchDate: "" })).toMatchObject({
        name: null,
        notes: null,
        batchDate: null,
      });
    }));

  it("applies exactly the reviewed materials and gives the old ones back", () =>
    withFactoryWorld(async (w) => {
      const { supplier, container, stock, mix, source } = await mixes(w);
      const upstream = await mix("UP", "30", "3", { used_kg: "10" });
      const batch = await mix("MIX", "50", "2.2", {});
      await source(batch, "40", { supplier_id: supplier, container_id: container });
      await source(batch, "10", { source_batch_id: upstream, cost_per_kg: "3" });
      const url = `/api/factory/mix-batches/${batch}`;
      const body = {
        supplierSources: [{ supplierId: supplier, weightKg: "30" }],
        batchSources: [{ sourceBatchId: upstream, weightKg: "20" }],
        sourceEditReason: "Weighed again after sorting",
      };
      const review = await ok(w, "patch", url, { ...body, sourceEditPreview: true });
      expect(review).toMatchObject({ allowed: true, estimatedTotalCost: "120.0000000", warnings: [] });
      const apply = { ...body, confirmSourceEdit: true };
      await expectReplies(w, [["patch", url, { ...apply, sourceEditReviewHash: "old" }, 409]]);
      await ok(w, "patch", url, { ...apply, sourceEditReviewHash: review.reviewHash });
      const kg = await w.q(
        `SELECT (SELECT used_kg::float8 FROM factory_raw_stock WHERE id = $1) AS raw,
                (SELECT used_kg::float8 FROM factory_mix_batches WHERE id = $2) AS upstream,
                (SELECT total_cost::float8 FROM factory_mix_batches WHERE id = $3) AS cost`,
        [stock, upstream, batch]
      );
      expect(kg).toEqual([{ raw: 30, upstream: 20, cost: 120 }]);
    }));
});

describe("the plan of a production day", () => {
  it("counts the bales of the planned workers, narrowed to the chosen teams, and is copied to the next day", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const worker = (full_name: string) => insert("factory_workers", { company_id: w.companyId, full_name });
      const [ana, ben] = [await worker("Ana"), await worker("Ben")];
      const team = (name: string, ids: unknown) =>
        insert("factory_worker_categories", { company_id: w.companyId, name, worker_ids: JSON.stringify(ids) });
      const [pressers, empty] = [await team("Press", [ana]), await team("Empty", [])];
      for (const [n, finalized_by] of [ana, ana, ben].entries())
        await insert("factory_bales", {
          company_id: w.companyId,
          reference_number: `${w.tag}B${n}`,
          status: "IN_STOCK",
          stock_entry_date: day,
          finalized_by,
        });
      const url = `/api/factory/production-planner/${day}`;
      const entries = [{ workerId: ana, targetBales: 5, workerCount: 2 }, { workerId: ben }];
      const save = (categoryIds: number[], notes?: string) => ok(w, "post", url, { categoryIds, entries, notes });
      expect(await ok(w, "get", url)).toEqual({ plan: null, entries: [], actuals: {} });
      expect(await ok(w, "get", `${url}/worker-targets`)).toEqual({});
      await save([]);
      const plan = await ok(w, "get", url);
      expect(plan.actuals).toEqual({ [ana]: 2, [ben]: 1 });
      expect(plan.entries).toMatchObject([
        { workerName: "Ana", targetBales: 5, workerCount: 2 },
        { workerName: "Ben", targetBales: 0, workerCount: 0 },
      ]);
      await save([pressers], "Early start");
      expect(await ok(w, "get", url)).toMatchObject({
        plan: { categoryIds: [pressers], notes: "Early start" },
        actuals: { [ana]: 2, [ben]: 0 },
      });
      await save([empty]);
      expect((await ok(w, "get", url)).actuals).toEqual({});
      expect(await ok(w, "get", `${url}/worker-targets`)).toMatchObject({ [ana]: { targetBales: 5, workerCount: 2 } });
      const next = "/api/factory/production-planner/2026-06-12/copy-previous";
      expect(await ok(w, "get", next)).toMatchObject({ categoryIds: [empty], fromDate: day, notes: "" });
      await w.q("UPDATE factory_production_plans SET category_ids = 'broken' WHERE company_id = $1", [w.companyId]);
      expect((await ok(w, "get", next)).categoryIds).toEqual([]);
      expect((await ok(w, "get", url)).plan.categoryIds).toEqual([]);
      await ok(w, "post", url, {});
      expect(await ok(w, "get", url)).toMatchObject({ entries: [], actuals: {} });
      await ok(w, "delete", url);
      expect((await ok(w, "get", url)).plan).toBeNull();
      expect(await ok(w, "get", next)).toEqual({ entries: [], categoryIds: [], fromDate: null });
    }));
});

describe("a shop's catalogue", () => {
  it("offers the values of a column, with or without a search, and shows styles without variants or brand", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        for (const code of ["SHIRT", "SHOE"]) {
          const made = await w.agent.post("/api/retail/products").send({
            code,
            name: `${code} Linen`,
            category: "Summer",
            brandName: "Acme",
            variants: [
              {
                size: "M",
                barcode: `${w.tag}${code}`,
                cost: 8,
                sellingPrice: 20,
                stocks: [{ locationId: w.locationId, quantity: 10 }],
              },
            ],
          });
          expect(made.status, made.text).toBeLessThan(300);
        }
        await insert("retail_products", { company_id: w.companyId, code: "BARE", name: "Bare" });
        const url = "/api/retail/products-page";
        const values = async (query: string) => (await ok(w, "get", `${url}?${query}`)).values;
        expect((await values("headerField=units&headerSearch=")).map(Number)).toEqual([0, 10]);
        expect((await values("headerField=minSellingPrice&headerSearch=20")).map(Number)).toEqual([20]);
        expect(await values("headerField=product&headerSearch=acme&headerOffset=0")).toEqual(["Acme"]);
        expect(await values("headerField=product&headerSearch=&headerOffset=5")).toEqual([]);
        await expectReplies(w, [
          ["get", `${url}?headerField=nothing&headerSearch=`, null, 400, "Invalid column facet request"],
          ["get", `${url}?headerField=product`, null, 400, "Invalid column facet request"],
          ["get", `${url}?headerField=product&headerSearch=&headerOffset=x`, null, 400, "Invalid column facet request"],
          ["get", `${url}?headerFilters=broken`, null, 400, "Invalid column filters"],
          ["get", `/api/retail/media/x`, null, 404, "Image not found"],
          ["get", `/api/retail/media/${MISSING_ID}`, null, 404, "Image not found"],
        ]);
        const page = await ok(w, "get", `${url}?sort=name`);
        expect(
          page.items.map((item: { code: string; variants: unknown[] }) => [item.code, item.variants.length])
        ).toEqual([
          ["BARE", 0],
          ["SHIRT", 1],
          ["SHOE", 1],
        ]);
        expect(page.items[0]).toMatchObject({ minSellingPrice: 0, totalQuantity: 0 });
        const listed = async (query: string) =>
          (await ok(w, "get", `${url}?${query}`)).items.map((item: { code: string }) => item.code);
        expect(await listed("brandId=none")).toEqual(["BARE"]);
        expect(await listed("category=__uncategorized__")).toEqual(["BARE"]);
        expect(await listed("photoStatus=with")).toEqual([]);
        expect(await listed("priceStatus=unpriced")).toEqual([]);
        expect(await listed(`stockStatus=in&locationId=${w.locationId}&search=shoe`)).toEqual(["SHOE"]);
        const navigation = await ok(w, "get", "/api/retail/catalog-navigation");
        expect(JSON.stringify(navigation)).toContain("Summer");
        const facets = await ok(w, "get", "/api/retail/catalog-facets?overview=1&archived=include");
        expect(JSON.stringify(facets)).toContain("Summer");
      },
      { companyType: "retail" }
    ));
});
