/**
 * Multipart uploads and the company scope, against PostgreSQL in one
 * rolled-back transaction per test.
 *
 * The request-level company guard runs before a route's multer middleware has
 * parsed the form, so it never sees a companyId sent as a form field.
 * validateRequest (mounted after multer) re-checks that field, and the worker
 * and bale photo uploads use only the session company. A bale photo also needs
 * a bale of that company.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const UPLOAD_DIRS = ["workers", "bale-photos"].map((dir) => path.join(process.cwd(), "uploads", dir));
const before = new Map<string, Set<string>>();
const PNG = Buffer.from("89504e470d0a1a0a", "hex");

const listing = (dir: string) => new Set(fs.existsSync(dir) ? fs.readdirSync(dir) : []);

beforeAll(() => {
  for (const dir of UPLOAD_DIRS) before.set(dir, listing(dir));
});

// The uploads are written to disk by multer; remove the ones these tests made.
afterAll(() => {
  for (const dir of UPLOAD_DIRS) {
    const existing = before.get(dir) ?? new Set<string>();
    for (const name of listing(dir)) if (!existing.has(name)) fs.rmSync(path.join(dir, name), { force: true });
  }
});

async function otherCompany(w: FactoryWorld) {
  return w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${w.tag}OTHER`]
  );
}

const worker = (w: FactoryWorld, companyId: number) =>
  w.one(`INSERT INTO factory_workers (company_id, full_name) VALUES ($1, 'Photo Worker') RETURNING id`, [companyId]);

const bale = (w: FactoryWorld, companyId: number) =>
  w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, status)
     VALUES ($1, $2, $2, '20', 'IN_STOCK') RETURNING id`,
    [companyId, `${w.tag}B${companyId}`]
  );

describe("worker photo upload", () => {
  it("refuses another company's id sent as a form field and changes nothing", async () => {
    await withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const foreignWorker = await worker(w, other);

      const response = await w.agent
        .post(`/api/factory/workers/${foreignWorker}/photo`)
        .field("companyId", String(other))
        .attach("photo", PNG, "a.png");
      expect(response.status).toBe(403);

      const [row] = await w.q<{ photo_url: string | null }>(`SELECT photo_url FROM factory_workers WHERE id = $1`, [
        foreignWorker,
      ]);
      expect(row.photo_url).toBeNull();
    });
  });

  it("does not accept a companyId form field even for the session company", async () => {
    await withFactoryWorld(async (w) => {
      const own = await worker(w, w.companyId);
      const response = await w.agent
        .post(`/api/factory/workers/${own}/photo`)
        .field("companyId", String(w.companyId))
        .attach("photo", PNG, "a.png");
      expect(response.status).toBe(400);
    });
  });

  it("cannot reach another company's worker without the form field either", async () => {
    await withFactoryWorld(async (w) => {
      const foreignWorker = await worker(w, await otherCompany(w));
      const response = await w.agent.post(`/api/factory/workers/${foreignWorker}/photo`).attach("photo", PNG, "a.png");
      expect(response.status).toBe(404);
    });
  });

  it("updates a worker of the session company", async () => {
    await withFactoryWorld(async (w) => {
      const own = await worker(w, w.companyId);
      const response = await w.agent.post(`/api/factory/workers/${own}/photo`).attach("photo", PNG, "a.png");
      expect(response.status, response.text).toBe(200);
      expect(response.body.photoUrl).toMatch(/^\/api\/factory\/uploads\/workers\//);
    });
  });
});

describe("bale photo upload", () => {
  it("refuses another company's id sent as a form field and stores nothing", async () => {
    await withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const foreignBale = await bale(w, other);

      const response = await w.agent
        .post(`/api/factory/bales/${foreignBale}/photos`)
        .field("companyId", String(other))
        .attach("photo", PNG, "a.png");
      expect(response.status).toBe(403);
      expect(await w.q(`SELECT 1 FROM factory_bale_photos WHERE bale_id = $1`, [foreignBale])).toHaveLength(0);
    });
  });

  it("refuses a bale of another company", async () => {
    await withFactoryWorld(async (w) => {
      const foreignBale = await bale(w, await otherCompany(w));
      const response = await w.agent.post(`/api/factory/bales/${foreignBale}/photos`).attach("photo", PNG, "a.png");
      expect(response.status).toBe(404);
      expect(await w.q(`SELECT 1 FROM factory_bale_photos WHERE bale_id = $1`, [foreignBale])).toHaveLength(0);
    });
  });

  it("stores a photo for a bale of the session company", async () => {
    await withFactoryWorld(async (w) => {
      const own = await bale(w, w.companyId);
      const response = await w.agent.post(`/api/factory/bales/${own}/photos`).attach("photo", PNG, "a.png");
      expect(response.status, response.text).toBe(200);
      const rows = await w.q<{ company_id: number }>(`SELECT company_id FROM factory_bale_photos WHERE bale_id = $1`, [
        own,
      ]);
      expect(rows).toEqual([{ company_id: w.companyId }]);
    });
  });
});
