/**
 * After a factory write is saved, the Arabic article names of exactly the
 * record it touched are filled in; the write's own answer never changes.
 */
import express, { type Express } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { registerFactoryBilingualSnapshotRoutes } from "../server/routes/factory/bilingual-snapshot/factoryBilingualSnapshotRoutes";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

/** The factory write middleware in front of a route that answers whatever the test asks for. */
function appFor(companyId: number | null): Express {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { session: { factoryCompanyId: companyId } });
    next();
  });
  registerFactoryBilingualSnapshotRoutes(app);
  app.use("/api/factory", (req, res) => {
    res.status(Number(req.get("x-status") ?? 200)).json(req.body?.reply ?? { saved: true });
  });
  return app;
}

async function records(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const productId = await insert("factory_bale_products", {
    company_id: w.companyId,
    code: "SHO",
    article_code: "SHO",
    name: "Shoes",
    name_ar: "أحذية",
  });
  const customerId = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Buyer" });
  const proforma = async (name: string) => {
    const id = await insert("customer_proformas", { company_id: w.companyId, customer_id: customerId, name });
    const line = { proforma_id: id, article_code: "SHO", product_name: "Shoes", price_per_bale: "20", quantity: "4" };
    return { id, lineId: await insert("customer_proforma_lines", line) };
  };
  const order = async () => {
    const id = await insert("customer_orders", {
      company_id: w.companyId,
      customer_id: customerId,
      order_date: "2026-05-01",
      status: "LOADING",
    });
    const line = {
      order_id: id,
      article_code: "SHO",
      bale_name: "Shoes",
      price_per_bale: "20",
      total_price: "20",
      total_weight: "50",
      weight_per_bale: "50",
    };
    return { id, lineId: await insert("customer_order_lines", line) };
  };
  const bale = (reference: string) =>
    insert("factory_bales", {
      company_id: w.companyId,
      reference_number: reference,
      product_id: productId,
      article_code: "SHO",
      product_name: "Shoes",
    });
  // The database may name new rows itself; these tests start from rows that miss the name.
  const blank = async () => {
    await w.q("UPDATE customer_proforma_lines SET product_name_ar = NULL WHERE article_code = 'SHO'");
    await w.q("UPDATE customer_order_lines SET bale_name_ar = NULL WHERE article_code = 'SHO'");
    await w.q("UPDATE factory_bales SET product_name_ar = NULL WHERE company_id = $1", [w.companyId]);
  };
  const named = async () => {
    const id = async (rows: Promise<{ id: number }[]>) => (await rows).map((row) => row.id);
    return {
      proformaLines: await id(
        w.q(
          "SELECT l.id FROM customer_proforma_lines l JOIN customer_proformas p ON p.id = l.proforma_id WHERE p.company_id = $1 AND l.product_name_ar = 'أحذية' ORDER BY 1",
          [w.companyId]
        )
      ),
      orderLines: await id(
        w.q(
          "SELECT l.id FROM customer_order_lines l JOIN customer_orders o ON o.id = l.order_id WHERE o.company_id = $1 AND l.bale_name_ar = 'أحذية' ORDER BY 1",
          [w.companyId]
        )
      ),
      bales: await id(
        w.q("SELECT id FROM factory_bales WHERE company_id = $1 AND product_name_ar = 'أحذية' ORDER BY 1", [
          w.companyId,
        ])
      ),
    };
  };
  return { productId, proforma, order, bale, blank, named };
}

const NONE = { proformaLines: [], orderLines: [], bales: [] };

describe("Arabic names after a factory write", () => {
  it("fills in only the changed or newly created record", async () => {
    await withFactoryWorld(async (w) => {
      const app = appFor(w.companyId);
      const r = await records(w);
      const [p1, p2] = [await r.proforma("P1"), await r.proforma("P2")];
      const [o1, o2] = [await r.order(), await r.order()];
      const [b1, b2] = [await r.bale("B-1"), await r.bale("B-2")];
      const after = async (method: "post" | "patch", path: string, reply: object = { saved: true }) => {
        await r.blank();
        const res = await request(app)[method](`/api/factory${path}`).send({ reply });
        expect(res.status).toBe(200);
        expect(res.body).toEqual(reply);
        return r.named();
      };
      expect(await after("patch", `/customer-proformas/${p1.id}`)).toEqual({ ...NONE, proformaLines: [p1.lineId] });
      expect(await after("post", "/customer-proformas", { id: p2.id })).toEqual({
        ...NONE,
        proformaLines: [p2.lineId],
      });
      expect(await after("patch", `/customer-orders/${o1.id}/verify`)).toEqual({ ...NONE, orderLines: [o1.lineId] });
      expect(await after("post", "/customer-orders", { id: o2.id })).toEqual({ ...NONE, orderLines: [o2.lineId] });
      expect(await after("post", "/customer-orders-loading", { id: o1.id })).toEqual({
        ...NONE,
        orderLines: [o1.lineId],
      });
      expect(await after("patch", `/bales/${b1}`)).toEqual({ ...NONE, bales: [b1] });
      expect(await after("post", "/bales", { id: b2 })).toEqual({ ...NONE, bales: [b2] });
      // Scopes whose own rows have no missing name leave every other record alone.
      for (const path of ["/factory-pos/sales/1", "/dispatch-batches/1", "/bale-recode/1", "/invoice-loading/1"]) {
        expect(await after("patch", path)).toEqual(NONE);
      }
      // A write that names no single record fills in all of them.
      const all = { proformaLines: [p1.lineId, p2.lineId], orderLines: [o1.lineId, o2.lineId], bales: [b1, b2] };
      expect(await after("post", "/bales/bulk-label", [])).toEqual(all);
      expect(await after("patch", `/bale-products/${r.productId}`)).toEqual(all);
    });
  });

  it("fills in only a new product's own article code, and keeps names that are already there", async () => {
    await withFactoryWorld(async (w) => {
      const app = appFor(w.companyId);
      const r = await records(w);
      const [waiting, kept] = [await r.proforma("P1"), await r.proforma("P2")];
      const other = await rowInserter(w.one)("factory_bale_products", {
        company_id: w.companyId,
        code: "BAG",
        article_code: "BAG",
        name: "Bags",
        name_ar: "حقائب",
      });
      await r.blank();
      const create = (id: number) =>
        request(app).post("/api/factory/bale-products").send({ reply: { id } }).expect(200, { id });
      await create(other);
      expect(await r.named()).toEqual(NONE);
      await w.q("UPDATE customer_proforma_lines SET product_name_ar = 'قديم' WHERE id = $1", [kept.lineId]);
      await create(r.productId);
      expect(await r.named()).toEqual({ ...NONE, proformaLines: [waiting.lineId] });
      const [line] = await w.q("SELECT product_name_ar AS ar FROM customer_proforma_lines WHERE id = $1", [
        kept.lineId,
      ]);
      expect(line.ar).toBe("قديم");
    });
  });

  it("leaves names alone after refusals, notes, price edits, scans and requests without a factory", async () => {
    await withFactoryWorld(async (w) => {
      const app = appFor(w.companyId);
      const r = await records(w);
      const order = await r.order();
      await r.blank();
      const factory = (path: string) => `/api/factory${path}`;
      const scan = { compactBaleScan: true, bale: { id: 5 }, line: { id: order.lineId } };
      await request(app)
        .patch(factory(`/customer-orders/${order.id}/loading-note`))
        .send({})
        .expect(200);
      await request(app)
        .patch(factory(`/bale-products/${r.productId}`))
        .send({ sellingPrice: "3" })
        .expect(200);
      await request(app)
        .post(factory(`/customer-orders/${order.id}/bales`))
        .send({ reply: scan })
        .expect(200, scan);
      await request(app)
        .delete(factory(`/customer-orders/${order.id}`))
        .expect(200);
      await request(app).post(factory("/sheets/1")).send({}).expect(200);
      await request(app).post(factory("/bale-products/arabic-import/preview")).send({}).expect(200);
      await request(app)
        .patch(factory(`/customer-orders/${order.id}`))
        .set("x-status", "409")
        .send({})
        .expect(409);
      await request(appFor(null))
        .patch(factory(`/customer-orders/${order.id}`))
        .send({})
        .expect(200, { saved: true });
      expect(await r.named()).toEqual(NONE);
      // With other fields beside the price the catalogue name is carried over again.
      await request(app)
        .patch(factory(`/bale-products/${r.productId}`))
        .send({ sellingPrice: "3", name: "Shoes" })
        .expect(200);
      expect((await r.named()).orderLines).toEqual([order.lineId]);
    });
  });
});

describe("filling in missing Arabic names on request", () => {
  const URL = "/api/factory/bilingual-snapshots/backfill";

  it("previews, asks for the confirmation, then fills in and records what it did", async () => {
    await withFactoryWorld(async (w) => {
      const r = await records(w);
      const order = await r.order();
      await r.blank();
      const preview = await w.agent.post(URL).send({});
      expect(preview.status).toBe(200);
      expect(preview.body).toMatchObject({
        dryRun: true,
        plan: { totals: { missing: 1, resolvable: 1, orphaned: 0, finalized: 0 } },
        options: { includeFinalized: false, overwrite: false },
      });
      const unconfirmed = await w.agent.post(URL).send({ apply: "1" });
      expect(unconfirmed.status).toBe(400);
      expect(unconfirmed.body.requiredConfirmation).toBe("APPLY_ARABIC_SNAPSHOT_BACKFILL");
      expect(await r.named()).toEqual(NONE);
      const applied = await w.agent
        .post(URL)
        .send({ apply: true, includeFinalized: 1, overwrite: "true", confirmation: "APPLY_ARABIC_SNAPSHOT_BACKFILL" });
      expect(applied.status, applied.text).toBe(200);
      expect(applied.body).toMatchObject({
        dryRun: false,
        before: { totals: { missing: 1 } },
        applied: { byTable: { customer_order_lines: 1 } },
        after: { totals: { missing: 0 } },
      });
      expect((await r.named()).orderLines).toEqual([order.lineId]);
      const manager = await w.agentFor("Manager");
      expect((await manager.post(URL).send({})).status).toBe(403);
    });
  });
});
