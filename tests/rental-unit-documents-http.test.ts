import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const original = Buffer.from("%PDF-1.7\noriginal rental agreement\n%%EOF");
const replacement = Buffer.from("%PDF-1.7\nreplacement rental agreement\n%%EOF");
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF1sAAAAASUVORK5CYII=",
  "base64"
);

const unit = (w: FactoryWorld, companyId: number, number: string, module = "FACTORY") =>
  w.one(
    `INSERT INTO property_units (company_id, module, unit_type, unit_number, location_group, active)
     VALUES ($1, $2, 'WAREHOUSE', $3, 'Documents tests', true) RETURNING id`,
    [companyId, module, number]
  );

const endpoint = (unitId: number) => `/api/factory/rental/units/${unitId}/documents`;

describe("rental unit document HTTP lifecycle", () => {
  it("retains multiple files independently of rental state, replaces atomically, and deletes only the chosen document", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w, w.companyId, "DOC-01");
      const url = endpoint(id);
      const accountingBefore = await w.q(
        `SELECT (SELECT count(*) FROM vouchers WHERE company_id = $1)::text AS vouchers,
                (SELECT count(*) FROM property_payments WHERE company_id = $1)::text AS payments`,
        [w.companyId]
      );
      const empty = await w.agent.get(url);
      expect(empty.status, empty.text).toBe(200);
      expect(empty.body.documents).toEqual([]);

      const uploaded = await w.agent
        .post(url)
        .field("displayName", "Rental agreement")
        .attach("file", original, { filename: "lease.pdf", contentType: "application/pdf" });
      expect(uploaded.status, uploaded.text).toBe(201);
      const docId = uploaded.body.id;
      expect(uploaded.body).not.toHaveProperty("fileData");
      const photo = await w.agent
        .post(url)
        .field("displayName", "Warehouse photo")
        .attach("file", png, { filename: "photo.png", contentType: "image/png" });
      expect(photo.status, photo.text).toBe(201);

      const list = await w.agent.get(url);
      expect(list.status).toBe(200);
      expect(list.body.documents.map((d: { id: number }) => d.id)).toEqual([photo.body.id, docId]);
      expect(list.body.documents.every((d: object) => !("fileData" in d))).toBe(true);

      const fileUrl = `${url}/${docId}/file`;
      const preview = await w.agent.get(fileUrl);
      expect(preview.status).toBe(200);
      expect(preview.headers["content-type"]).toContain("application/pdf");
      expect(preview.headers["content-disposition"]).toMatch(/^inline/);
      expect(preview.headers["cache-control"]).toBe("private, no-store");
      const download = await w.agent.get(`${fileUrl}?download=1`).buffer(true);
      expect(download.status).toBe(200);
      expect(download.headers["content-disposition"]).toMatch(/^attachment/);
      expect(download.body).toEqual(original);

      const refused = await w.agent
        .put(`${url}/${docId}`)
        .attach("file", Buffer.from("<html>"), { filename: "fake.pdf", contentType: "application/pdf" });
      expect(refused.status).toBe(400);
      expect((await w.agent.get(`${fileUrl}?download=1`).buffer(true)).body).toEqual(original);

      const replaced = await w.agent
        .put(`${url}/${docId}`)
        .attach("file", replacement, { filename: "renewed.pdf", contentType: "application/pdf" });
      expect(replaced.status, replaced.text).toBe(200);
      expect(replaced.body.id).toBe(docId);
      expect(replaced.body.displayName).toBe("Rental agreement");
      expect((await w.agent.get(`${fileUrl}?download=1`).buffer(true)).body).toEqual(replacement);

      await w.q("UPDATE property_units SET active = false WHERE id = $1", [id]);
      expect((await w.agent.get(url)).body.documents).toHaveLength(2);
      expect((await w.agent.get(`${fileUrl}?download=1`).buffer(true)).body).toEqual(replacement);
      expect((await w.agent.delete(`${url}/${docId}`)).status).toBe(200);
      expect((await w.agent.get(fileUrl)).status).toBe(404);
      expect((await w.agent.get(url)).body.documents.map((d: { id: number }) => d.id)).toEqual([photo.body.id]);
      expect(await w.q(
        `SELECT (SELECT count(*) FROM vouchers WHERE company_id = $1)::text AS vouchers,
                (SELECT count(*) FROM property_payments WHERE company_id = $1)::text AS payments`,
        [w.companyId]
      )).toEqual(accountingBefore);
    }));

  it("denies other-company and other-unit access, and rejects read-only mutations", () =>
    withFactoryWorld(async (w) => {
      const id = await unit(w, w.companyId, "DOC-02");
      const otherUnit = await unit(w, w.companyId, "DOC-03");
      const foreignCompany = await w.one(
        "INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id",
        [`${w.tag}X`]
      );
      const foreignUnit = await unit(w, foreignCompany, "DOC-04");
      const otherModule = await unit(w, w.companyId, "DOC-05", "ERP");
      const url = endpoint(id);
      const uploaded = await w.agent.post(url).attach("file", original, "lease.pdf");
      expect(uploaded.status, uploaded.text).toBe(201);
      const docId = uploaded.body.id;

      expect((await w.agent.get(endpoint(foreignUnit))).status).toBe(404);
      expect((await w.agent.get(endpoint(otherModule))).status).toBe(404);
      expect((await w.agent.get(`${endpoint(otherUnit)}/${docId}/file`)).status).toBe(404);
      expect((await w.agent.delete(`${endpoint(otherUnit)}/${docId}`)).status).toBe(404);
      expect((await w.agent.put(`${endpoint(otherUnit)}/${docId}`).attach("file", replacement, "lease.pdf")).status).toBe(404);

      const viewer = await w.agentFor("View Only");
      expect((await viewer.post(url).attach("file", replacement, "lease.pdf")).status).toBe(403);
      expect((await viewer.put(`${url}/${docId}`).attach("file", replacement, "lease.pdf")).status).toBe(403);
      expect((await viewer.delete(`${url}/${docId}`)).status).toBe(403);
      expect((await w.agent.get(`${url}/${docId}/file?download=1`).buffer(true)).body).toEqual(original);
    }));
});
