/** Production planning, daily targets, raw usage reports, the French catalogue, the monthly matrix and the pressing history. */
import type { Response as AgentResponse } from "superagent";
import { PDFParse } from "pdf-parse";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const MISSING = 2_147_481_900;
const worker = (w: FactoryWorld, name: string, companyId = w.companyId) =>
  w.one(`INSERT INTO factory_workers (company_id, full_name) VALUES ($1, $2) RETURNING id`, [companyId, name]);
const team = (w: FactoryWorld, name: string, ids: number[]) =>
  w.one(`INSERT INTO factory_worker_categories (company_id, name, worker_ids) VALUES ($1, $2, $3) RETURNING id`, [
    w.companyId,
    name,
    JSON.stringify(ids),
  ]);
const otherCompany = (w: FactoryWorld) =>
  w.one(`INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`, [
    `${w.tag}O`,
  ]);
const product = (w: FactoryWorld, code: string, name: string, extra: Record<string, unknown> = {}) =>
  rowInserter(w.one)("factory_bale_products", { company_id: w.companyId, code, article_code: code, name, ...extra });

const pdfBody = (res: AgentResponse, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => done(null, Buffer.concat(chunks)));
};
async function pdfText(body: Buffer) {
  const parser = new PDFParse({ data: new Uint8Array(body) });
  try {
    return (await parser.getText()).pages.map((page) => page.text);
  } finally {
    await parser.destroy();
  }
}

describe("the production plan", () => {
  const url = (date: string) => `/api/factory/production-planner/${date}`;
  it("is saved, replaced, compared with what was pressed, copied to the next day and deleted", () =>
    withFactoryWorld(async (w) => {
      const [ana, ben] = [await worker(w, "Ana"), await worker(w, "Ben")];
      const teamId = await team(w, "Line 1", [ana]);
      const save = (body: object) => w.agent.post(url("2026-05-04")).send(body);
      expect((await w.agent.get(`${url("2026-05-04")}/copy-previous`)).body).toEqual({
        entries: [],
        categoryIds: [],
        fromDate: null,
      });
      await save({ notes: "first", entries: [{ workerId: ben, targetBales: 1 }] });
      const saved = await save({
        notes: "push",
        categoryIds: [teamId],
        entries: [{ workerId: ana, targetBales: 12, workerCount: 2 }, { workerId: ben }],
      });
      expect(saved.body, saved.text).toEqual({ message: "Plan saved successfully" });
      for (let i = 0; i < 2; i += 1)
        await w.q(
          `INSERT INTO factory_bales (company_id, reference_number, finalized_by, finalized_at, stock_entry_date, status)
           VALUES ($1, $2, $3, '2026-05-04 10:00', '2026-05-04', 'IN_STOCK')`,
          [w.companyId, `${w.tag}-F${i}`, ana]
        );
      const { body } = await w.agent.get(url("2026-05-04"));
      expect(body.plan).toMatchObject({ categoryIds: [teamId], notes: "push" });
      expect(
        body.entries.map((entry: { workerId: number; targetBales: number }) => [entry.workerId, entry.targetBales])
      ).toEqual([
        [ana, 12],
        [ben, 0],
      ]);
      expect((await w.agent.get(`${url("2026-05-04")}/worker-targets`)).body[ana]).toBeDefined();
      const copied = (await w.agent.get(`${url("2026-05-06")}/copy-previous`)).body;
      expect(copied).toMatchObject({ categoryIds: [teamId], notes: "push" });
      expect(copied.entries).toHaveLength(2);
      const drop = () => w.agent.delete(url("2026-05-04")).send({});
      expect((await drop()).body).toEqual({ message: "Plan deleted" });
      expect(await w.q(`SELECT 1 FROM factory_production_plans WHERE company_id = $1`, [w.companyId])).toEqual([]);
      expect((await drop()).status).toBe(200);
    }));
});

describe("default daily targets", () => {
  it("are kept per worker of a saved group, one line per person", () =>
    withFactoryWorld(async (w) => {
      const [ana, ben] = [await worker(w, "Ana"), await worker(w, "Ben")];
      const foreign = await worker(w, "Zed", await otherCompany(w));
      await team(w, "Line 1", [ana]);
      const save = (records: object[], effectiveFrom = "2026-05-01") =>
        w.agent.post("/api/factory/staff-tracking/production-target-defaults").send({ effectiveFrom, records });
      const refused = async (records: object[], effectiveFrom?: string) => {
        const res = await save(records, effectiveFrom);
        expect(res.status).toBe(400);
        return String(res.body.message);
      };
      await refused([{ workerId: ana }], "May");
      await refused([]);
      await refused([{ workerId: foreign, targetBales: 1 }]);
      expect(await refused([{ workerId: ben, targetBales: 1 }])).toContain(
        "not assigned to a saved Production Planner group"
      );
      await refused([{ workerId: ana }, { workerId: ana }]);
      await refused([{ workerId: ana, targetBales: "many" }]);
      const saved = await save([{ workerId: ana, category: " Rags ", targetBales: 40 }]);
      expect(saved.body, saved.text).toEqual({ success: true, saved: 1, effectiveFrom: "2026-05-01" });
      await save([{ workerId: ana, category: "Rags", targetBales: "45" }]);
      expect(
        await w.q(
          `SELECT worker_id, category, target_bales::int AS target, created_by FROM factory_worker_production_target_defaults WHERE company_id = $1`,
          [w.companyId]
        )
      ).toEqual([{ worker_id: ana, category: "Rags", target: 45, created_by: w.userId }]);
    }));
});

describe("the payroll report PDF", () => {
  it("repeats its headings on each page and ends with the totals", () =>
    withFactoryWorld(async (w) => {
      for (let i = 0; i < 60; i += 1)
        await w.q(
          `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, total_working_days,
             present_days, absent_days, base_salary, bonuses, net_salary)
           VALUES ($1, $2, '2026-05-01', '2026-05-31', 26, 25.5, 0.5, 100, 5, 105)`,
          [w.companyId, await worker(w, i ? `Worker ${i}` : "محمد علي")]
        );
      const pdf = await w.agent
        .post("/api/factory/payroll/export-pdf")
        .send({ companyId: w.companyId, startDate: "2026-05-01", endDate: "2026-05-31" })
        .buffer(true)
        .parse(pdfBody);
      const pages = await pdfText(pdf.body);
      expect(pages.length).toBeGreaterThan(1);
      for (const page of pages) expect(page).toMatch(/Code\s+Name\s+Days\s+Absent/);
      expect(pages.join(" ")).toContain("25.5/26");
      expect(pages.at(-1)).toMatch(/TOTALS\s+6000\.00.*300\.00\s+0\.00\s+6300\.00/s);
    }));
});

describe("raw material usage", () => {
  it("shows the cost in the PDF only when the factory does not hide it", () =>
    withFactoryWorld(async (w) => {
      const batch = await w.one(
        `INSERT INTO factory_mix_batches (company_id, batch_code, name, batch_date, cost_per_kg, total_cost, total_weight_kg)
         VALUES ($1, 'MB-9', 'Winter', '2026-05-04', 0.75, 75, 100) RETURNING id`,
        [w.companyId]
      );
      await w.q(
        `INSERT INTO factory_daily_usages (company_id, mix_batch_id, kg_used, used_date) VALUES ($1, $2, 30, '2026-05-04')`,
        [w.companyId, batch]
      );
      const text = async () => {
        const request = w.agent.get("/api/factory/daily-report/export").query({ date: "2026-05-04", format: "pdf" });
        return (await pdfText((await request.buffer(true).parse(pdfBody)).body)).join(" ");
      };
      expect(await text()).toMatch(/Cost\/KG.*\$0\.75/s);
      await w.q(`INSERT INTO factory_settings (company_id, hide_avg_cost) VALUES ($1, TRUE)`, [w.companyId]);
      const hidden = await text();
      expect(hidden).toContain("MB-9");
      expect(hidden).not.toMatch(/Cost|\$/);
    }));

  it("is exported for a day or for all time as Excel or PDF", () =>
    withFactoryWorld(async (w) => {
      const batch = await w.one(
        `INSERT INTO factory_mix_batches (company_id, batch_code, name, batch_date, cost_per_kg, total_cost, total_weight_kg)
         VALUES ($1, 'MB-1', 'Winter', '2026-05-04', 0.5, 50, 100) RETURNING id`,
        [w.companyId]
      );
      await w.q(
        `INSERT INTO factory_daily_usages (company_id, mix_batch_id, kg_used, used_date, operator_user, notes)
         VALUES ($1, $2, 30, '2026-05-04', 'Ana', 'night'), ($1, $2, 12, '2026-05-05', NULL, NULL)`,
        [w.companyId, batch]
      );
      const url = "/api/factory/daily-report/export";
      expect((await w.agent.get(url).query({ date: "2026-05-04", format: "word" })).body.message).toContain(
        "Invalid format"
      );
      for (const query of [{ date: "2026-05-04" }, { allTime: "true" }]) {
        const pdf = await w.agent
          .get(url)
          .query({ ...query, format: "pdf" })
          .buffer(true)
          .parse(pdfBody);
        expect(pdf.headers["content-type"]).toContain("application/pdf");
        expect(pdf.body.subarray(0, 4).toString()).toBe("%PDF");
        expect((await w.agent.get(url).query({ ...query, format: "excel" })).headers["content-type"]).toContain(
          "spreadsheetml"
        );
      }
      const day = (await w.agent.get("/api/factory/daily-report").query({ date: "2026-05-04" })).body;
      expect(JSON.stringify(day)).toContain("MB-1");

      const supplier = await w.one(
        `INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Rag House') RETURNING id`,
        [w.companyId]
      );
      await w.q(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, source_type, weight_kg, cost_per_kg, total_cost, supplier_id) VALUES ($1, 'supplier', 25, 0.4, 10, $2)`,
        [batch, supplier]
      );
      const mix = (await w.agent.get("/api/factory/mix-batches-by-date").query({ date: "2026-05-04" })).body;
      const rows = Array.isArray(mix) ? mix : mix.batches;
      expect(rows).toEqual([
        expect.objectContaining({
          id: batch,
          sources: [expect.objectContaining({ weightKg: 25, totalCost: 10, percentOfBatch: 25 })],
        }),
      ]);
    }));
});

describe("the French catalogue", () => {
  it("answers with French names and searches them", () =>
    withFactoryWorld(async (w) => {
      const category = await w.one(
        `INSERT INTO factory_categories (company_id, name, name_fr) VALUES ($1, 'Shoes', 'Chaussures') RETURNING id`,
        [w.companyId]
      );
      const id = await product(w, "SH", "Shoes A", { name_fr: "Chaussures A", category_id: category });
      await product(w, "RG", "Rags");
      const get = (path: string, query: object = {}) =>
        w.agent.get(`/api/factory/${path}`).query({ lang: "fr", ...query });
      const categories = (await get("categories", { q: "chaus" })).body;
      expect(categories).toEqual([expect.objectContaining({ id: category })]);
      expect(JSON.stringify(categories)).toContain("Chaussures");
      expect((await get("categories")).body).toHaveLength(1);
      const products = (await get("bale-products", { q: "chaussures" })).body;
      expect(products.map((row: { id: number }) => row.id)).toEqual([id]);
      expect((await get("bale-products")).body).toHaveLength(2);
      const one = await get(`bale-products/${id}`);
      expect(JSON.stringify(one.body)).toContain("Chaussures A");
      expect((await get(`bale-products/${MISSING}`)).status).toBe(404);
      expect((await get("bale-products/x")).status).toBeGreaterThanOrEqual(400);
    }));
});

describe("the monthly production matrix", () => {
  it("counts bales by month and keeps one shared order of active products", () =>
    withFactoryWorld(async (w) => {
      const [a, b] = [await product(w, "A", "Alpha"), await product(w, "B", "Beta")];
      const off = await product(w, "C", "Closed", { active: false });
      await w.q(
        `INSERT INTO factory_bales (company_id, reference_number, article_code, stock_entry_date, status) VALUES ($1, $2, 'A', '2026-05-04', 'IN_STOCK')`,
        [w.companyId, `${w.tag}-MM`]
      );
      const url = "/api/factory/monthly-production-matrix";
      const order = (productIds: unknown) => w.agent.put(`${url}/order`).send({ productIds });
      for (const ids of [[a, a], [0], [a, off], [MISSING]]) expect((await order(ids)).status).toBe(400);
      expect((await order([b, a])).body.rowOrder).toEqual([b, a]);
      const { body } = await w.agent.get(url);
      expect(body.products.map((row: { name: string }) => row.name)).toEqual(["Alpha", "Beta"]);
      expect(JSON.stringify(body)).toContain('"2026-05"');
    }));
});

describe("pressing scans", () => {
  it("are confirmed once and listed with totals per worker", () =>
    withFactoryWorld(async (w) => {
      const base = "/api/factory/pressing-machines";
      await w.q(
        `INSERT INTO factory_user_profiles (company_id, user_id, display_name) VALUES ($1, $2, 'Ana Press')
         ON CONFLICT DO NOTHING`,
        [w.companyId, w.userId]
      );
      const refs = [1, 2].map((n) => `${w.tag}-PR${n}`);
      for (const ref of refs)
        await w.q(
          `INSERT INTO factory_bales (company_id, reference_number, bale_code, article_code, product_name, weight_kg, status)
           VALUES ($1, $2, $2, 'ART-A', 'Rags', 45.5, 'PENDING_PRESSING')`,
          [w.companyId, ref]
        );
      const { assignment } = (await w.agent.post(`${base}/activate`).send({})).body;
      const confirm = (referenceNumber: string, requestId: string = randomUUID()) =>
        w.agent.post(`${base}/confirm`).send({
          barcode: referenceNumber,
          requestId,
          assignmentId: assignment.assignmentId,
          machineId: assignment.machineId,
        });
      const requestId = randomUUID();
      const first = await confirm(refs[0], requestId);
      expect(first.status, first.text).toBe(201);
      expect((await confirm(refs[0], requestId)).body.id).toBe(first.body.id);
      expect((await confirm(refs[1], requestId)).body.code).toBe("PRESSING_REQUEST_ID_REUSED");
      const repeat = await confirm(refs[0]);
      expect(repeat.status).toBe(409);
      expect(repeat.body.previous.operatorName).toBe("Ana Press");
      expect((await confirm(refs[1])).status).toBe(201);

      const history = (query: object = {}) =>
        w.agent.get(`${base}/report`).query({ history: "complete", historyCompanyId: String(w.companyId), ...query });
      expect((await history({ historyCompanyId: "1" })).status).toBe(409);
      expect((await history({ headerFilters: "nonsense" })).status).toBe(400);
      expect((await history({ from: "2026-05-09", to: "2026-05-01" })).status).toBe(400);
      expect((await history({ headerField: "nope", headerSearch: "", headerOffset: "0" })).status).toBe(400);
      const all = await history();
      expect(all.status, all.text).toBe(200);
      expect(all.body.items).toHaveLength(2);
      expect(JSON.stringify(all.body)).toContain('"totalKg":"91.000"');
      const condensed = await history({ mode: "condensed" });
      expect(condensed.body.items).toEqual([expect.objectContaining({ articleCode: "ART-A", bales: 2 })]);
      const voided = await w.agent.post(`${base}/confirmations/${first.body.id}/void`).send({ reason: "Wrong bale" });
      expect(voided.status, voided.text).toBe(200);
      expect((await confirm(refs[0], requestId)).status).toBe(409);
      expect((await confirm(refs[0])).status).toBe(201);
      const withVoided = (await history({ status: "all" })).body;
      expect(withVoided.items).toHaveLength(3);
      expect(JSON.stringify(withVoided)).toContain('"voidedBales":1');
      const facet = await history({ headerField: "referenceNumber", headerSearch: "PR1", headerOffset: "0" });
      expect(JSON.stringify(facet.body)).toContain(refs[0]);
      expect(JSON.stringify(facet.body)).not.toContain(refs[1]);
    }));
});
