/**
 * Uploaded pictures are kept in the database, against PostgreSQL in one
 * rolled-back transaction per test.
 *
 * They used to be written only to the server's own disk, which every deploy
 * empties and a second server cannot see. Each test uploads through the real
 * route, checks that nothing was written to disk, and reads the picture back.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PNG = Buffer.from("89504e470d0a1a0a0000", "hex");

const onDisk = (folder: string, url: string) =>
  fs.existsSync(path.join(process.cwd(), "uploads", folder, url.split("/").pop() ?? ""));

const storedCount = async (w: FactoryWorld) =>
  (await w.q(`SELECT 1 FROM uploaded_images WHERE company_id = $1`, [w.companyId])).length;

async function expectPicture(w: FactoryWorld, url: string) {
  const picture = await w.agent.get(url);
  expect(picture.status, url).toBe(200);
  expect(picture.headers["content-type"]).toBe("image/png");
  expect(Buffer.compare(picture.body, PNG)).toBe(0);
}

/** Moves the stored picture to another company, so this company must no longer see it. */
async function giveToAnotherCompany(w: FactoryWorld) {
  const other = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${w.tag}OTHER`]
  );
  await w.q(`UPDATE uploaded_images SET company_id = $1 WHERE company_id = $2`, [other, w.companyId]);
}

describe("uploaded pictures survive a deploy", () => {
  it("keeps a worker photo in the database and hides it from other companies", async () => {
    await withFactoryWorld(async (w) => {
      const worker = await w.one(
        `INSERT INTO factory_workers (company_id, full_name) VALUES ($1, 'Photo Worker') RETURNING id`,
        [w.companyId]
      );
      const saved = await w.agent.post(`/api/factory/workers/${worker}/photo`).attach("photo", PNG, "a.png");
      expect(saved.status, saved.text).toBe(200);
      expect(onDisk("workers", saved.body.photoUrl)).toBe(false);
      await expectPicture(w, saved.body.photoUrl);

      await giveToAnotherCompany(w);
      expect((await w.agent.get(saved.body.photoUrl)).status).toBe(404);
    });
  });

  it("keeps a bale photo, and deleting it removes the stored copy", async () => {
    await withFactoryWorld(async (w) => {
      const bale = await w.one(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, status)
         VALUES ($1, $2, $2, '20', 'IN_STOCK') RETURNING id`,
        [w.companyId, `${w.tag}B`]
      );
      const saved = await w.agent.post(`/api/factory/bales/${bale}/photos`).attach("photo", PNG, "a.png");
      expect(saved.status, saved.text).toBe(200);
      expect(onDisk("bale-photos", saved.body.url)).toBe(false);
      await expectPicture(w, saved.body.url);

      expect((await w.agent.delete(`/api/factory/bale-photos/${saved.body.id}`)).status).toBe(200);
      expect(await storedCount(w)).toBe(0);
      expect((await w.agent.get(saved.body.url)).status).toBe(404);
    });
  });

  it("keeps a product image, and deleting it removes the stored copy", async () => {
    await withFactoryWorld(async (w) => {
      const saved = await w.agent
        .post("/api/factory/bale-product-images")
        .field("articleCode", "ART-1")
        .attach("image", PNG, "a.png");
      expect(saved.status, saved.text).toBe(200);
      expect(onDisk("product-images", saved.body.url)).toBe(false);
      await expectPicture(w, saved.body.url);

      expect((await w.agent.delete(`/api/factory/bale-product-images/${saved.body.id}`)).status).toBe(200);
      expect(await storedCount(w)).toBe(0);
    });
  });

  it("keeps a customer logo", async () => {
    await withFactoryWorld(async (w) => {
      const customer = await w.one(
        `INSERT INTO customers (company_id, legal_name, code) VALUES ($1, 'Logo Customer', $2) RETURNING id`,
        [w.companyId, `${w.tag}C`]
      );
      const saved = await w.agent.post(`/api/factory/customers/${customer}/logos`).attach("image", PNG, "a.png");
      expect(saved.status, saved.text).toBe(201);
      expect(onDisk("customer-logos", saved.body.filePath)).toBe(false);
      await expectPicture(w, `/api/factory/customer-logos/${saved.body.id}/image`);
    });
  });

  it("stores nothing when the worker belongs to nobody", async () => {
    await withFactoryWorld(async (w) => {
      expect((await w.agent.post("/api/factory/workers/2147483000/photo").attach("photo", PNG, "a.png")).status).toBe(
        404
      );
      expect(await storedCount(w)).toBe(0);
    });
  });

  it("still serves a picture left on a kept disk, and nothing outside its folder", async () => {
    await withFactoryWorld(async (w) => {
      const directory = path.join(process.cwd(), "uploads", "bale-photos");
      const name = `${w.tag}-legacy.png`;
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, name), PNG);
      try {
        await expectPicture(w, `/api/factory/uploads/bale-photos/${name}`);
        const outside = await w.agent.get("/api/factory/uploads/bale-photos/..%2F..%2Fpackage.json");
        expect([400, 404]).toContain(outside.status);
      } finally {
        fs.rmSync(path.join(directory, name), { force: true });
      }
    });
  });
});
