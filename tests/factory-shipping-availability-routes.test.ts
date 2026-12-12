/**
 * Factory shipping availability rows
 * (server/routes/factory/shipping-containers/availability.ts), in one
 * rolled-back company per test.
 *
 * Pinned: an edit refuses a blank or unparseable date, a non-numeric count, a
 * wrongly typed field and an empty body with 400, and another company's row is
 * not found - each leaving the row untouched; a valid edit stores each field,
 * blank notes become null, and archiving stamps (and unarchiving clears) the
 * archive time. Listing is company-scoped and newest first; delete only
 * removes the company's own row.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const URL = "/api/factory/shipping-availability";

const availability = (w: FactoryWorld, date: string, companyId = w.companyId) =>
  w.one(
    `INSERT INTO factory_shipping_availability (company_id, date, shipping_company, available_containers, note)
     VALUES ($1, $2, 'MSC', 3, 'keep') RETURNING id`,
    [companyId, date]
  );

const stored = async (w: FactoryWorld, id: number) =>
  (
    await w.q(
      `SELECT date::text, shipping_company, available_containers, note, details, is_archived, archived_at
         FROM factory_shipping_availability WHERE id = $1`,
      [id]
    )
  )[0];

const otherCompany = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${w.tag}O`.slice(0, 18)]
  );

describe("shipping availability edits", () => {
  it("refuses bad fields, empty edits and other companies' rows without changing them", () =>
    withFactoryWorld(async (w) => {
      const id = await availability(w, "2026-07-01");
      const foreign = await availability(w, "2026-07-02", await otherCompany(w));
      const before = await stored(w, id);
      const cases: [number, Record<string, unknown>, unknown][] = [
        [id, { date: " " }, { code: "REQUEST_VALIDATION_FAILED", message: "Invalid request data", field: "date" }],
        [
          id,
          { date: "next tuesday-ish" },
          { code: "REQUEST_VALIDATION_FAILED", message: "Invalid request data", field: "date" },
        ],
        [
          id,
          { availableContainers: "abc" },
          { code: "REQUEST_VALIDATION_FAILED", message: "Invalid request data", field: "availableContainers" },
        ],
        [id, {}, { message: "No fields to update" }],
        [foreign, { note: "mine now" }, { message: "Not found" }],
      ];
      for (const [rowId, body, expected] of cases) {
        const res = await w.agent.patch(`${URL}/${rowId}`).send(body);
        expect(res.status, JSON.stringify(body)).toBe(rowId === foreign ? 404 : 400);
        expect(res.body).toEqual(expected);
      }
      const wrongType = await w.agent.patch(`${URL}/${id}`).send({ isArchived: "yes" });
      expect(wrongType.status).toBe(400);
      expect(wrongType.body.code).toBe("REQUEST_VALIDATION_FAILED");
      expect(await stored(w, id)).toEqual(before);
      expect((await stored(w, foreign)).note).toBe("keep");
    }));

  it("stores every field, nulls blank notes and stamps or clears the archive time", () =>
    withFactoryWorld(async (w) => {
      const id = await availability(w, "2026-07-01");
      const res = await w.agent.patch(`${URL}/${id}`).send({
        date: "2026-07-09",
        shippingCompany: "Maersk",
        availableContainers: "5",
        note: "",
        details: "40ft only",
        isArchived: true,
      });
      expect(res.status).toBe(200);
      const archived = await stored(w, id);
      expect(archived).toMatchObject({
        date: "2026-07-09",
        shipping_company: "Maersk",
        available_containers: 5,
        note: null,
        details: "40ft only",
        is_archived: true,
      });
      expect(archived.archived_at).not.toBeNull();

      expect(
        (await w.agent.patch(`${URL}/${id}`).send({ isArchived: false, details: null, note: "back" })).status
      ).toBe(200);
      expect(await stored(w, id)).toMatchObject({ is_archived: false, archived_at: null, details: null, note: "back" });
    }));
});

describe("shipping availability list and delete", () => {
  it("lists only the company's rows, newest first, and deletes only its own", () =>
    withFactoryWorld(async (w) => {
      const older = await availability(w, "2026-06-01");
      const newer = await availability(w, "2026-08-01");
      const foreign = await availability(w, "2026-09-01", await otherCompany(w));
      const list = await w.agent.get(URL);
      expect(list.status).toBe(200);
      expect(list.body.map((r: { id: number }) => r.id)).toEqual([newer, older]);

      expect((await w.agent.delete(`${URL}/${foreign}`).send({})).body).toEqual({ ok: true });
      expect(await stored(w, foreign)).toBeDefined();
      expect((await w.agent.delete(`${URL}/${older}`).send({})).status).toBe(200);
      expect(await stored(w, older)).toBeUndefined();

      const created = await w.agent
        .post(URL)
        .send({ date: "2026-10-01", shippingCompany: "CMA", availableContainers: 2 });
      expect(created.status).toBe(200);
      expect(created.body).toMatchObject({ companyId: w.companyId, shippingCompany: "CMA", availableContainers: 2 });
    }));
});
