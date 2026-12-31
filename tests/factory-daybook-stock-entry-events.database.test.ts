/**
 * The Factory Daybook links each live bale to its latest stock-entry event,
 * read from the event's JSON. The links must be the same for the owner and for
 * a role under row security, whatever text an event holds.
 */
import { describe, expect, it } from "vitest";
import { linkedProductionBalesSql } from "../server/routes/factory/pagination/linkedProductionBalesSql";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { manifestEntry } from "./helpers/schemaManifest";

const DATE = "COALESCE(b.stock_entry_date, b.created_at::date)";
const PARSE_EVERY_EVENT = `
  SELECT DISTINCT ON (b.id) b.id, e.id AS event_id, e.created_by
    FROM factory_bales b
    LEFT JOIN (
      SELECT item->>'id' AS bale_key, f.id, f.created_by
        FROM factory_daybook_entries f
        CROSS JOIN LATERAL (SELECT CASE WHEN pg_input_is_valid(f.meta_json, 'jsonb') THEN f.meta_json::jsonb END AS meta OFFSET 0) m
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(m.meta->'bales') = 'array' THEN m.meta->'bales' ELSE '[]'::jsonb END) item
       WHERE f.company_id = $1 AND f.tx_type = 'BALE_STOCK_ENTRY'
    ) e ON e.bale_key = b.id::text
   WHERE b.company_id = $1 AND b.deleted_at IS NULL
   ORDER BY b.id, e.id DESC`;

describe("Factory Daybook stock-entry events", () => {
  it("has the event index and the stored bale ids in the schema manifest", () => {
    expect(manifestEntry("index", "public.factory_daybook_stock_entry_bales_idx")).toBeTruthy();
    expect(manifestEntry("column", "public.factory_daybook_entries.stock_entry_bale_ids")).toBeTruthy();
  });

  it("links every bale to the same event as parsing all of them", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [`${w.tag}O`]);
      const bales: number[] = [];
      for (let i = 0; i < 8; i++) {
        bales.push(
          await w.one(
            `INSERT INTO factory_bales (company_id, reference_number, status, stock_entry_date) VALUES ($1,$2,'IN_STOCK',$3) RETURNING id`,
            [w.companyId, `${w.tag}-${i}`, i % 2 ? "2026-06-01" : null]
          )
        );
      }
      const event = (meta: string | null, author: string, company = w.companyId, type = "BALE_STOCK_ENTRY") =>
        w.one(
          `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, created_by, meta_json)
           VALUES ($1,'2026-01-01',$2,'event',$3,$4) RETURNING id`,
          [company, type, author, meta]
        );
      const [a, b, c, d, e, f] = bales;
      // First, so that not even the first event this connection indexes may fail.
      for (const text of [null, "", "not json", "{", "null", "5"]) await event(text, "invalid");
      await event(JSON.stringify({ bales: [{ id: a }, { id: String(b) }, { id: a }] }), "first");
      const second = await event(JSON.stringify({ bales: [{ id: a }, { id: `${c}.0` }, { id: ` ${d}` }] }), "second");
      await event(JSON.stringify({ bales: [{ id: b }] }), "foreign", other);
      await event(JSON.stringify({ bales: [{ id: c }] }), "other type", w.companyId, "EXPENSE");
      await event(JSON.stringify({ bales: { id: d } }), "not a list");
      await event(JSON.stringify([{ id: d }]), "no bales key");
      await event(
        JSON.stringify({ bales: [e, null, "x", [], { id: null }, { id: true }, { ref: "no id" }] }),
        "odd items"
      );
      await event(`{"bales":[{"id":"99999999999999999999"},{"id":${f}}]}`, "huge id");

      const expected = await w.q(PARSE_EVERY_EVENT, [w.companyId]);
      expect(expected.filter((row) => row.event_id !== null)).toHaveLength(3);
      expect(expected.find((row) => row.id === a)).toMatchObject({ event_id: second, created_by: "second" });

      const linked = `WITH ${linkedProductionBalesSql("$1", DATE, ["b.company_id = $1", "b.deleted_at IS NULL"])}
        SELECT id, event_id, created_by FROM linked_bales ORDER BY id`;
      expect(await w.q(linked, [w.companyId])).toEqual(expected);

      await w.q("SELECT set_config('app.current_company_id', $1, true)", [String(w.companyId)]);
      await w.q("SET LOCAL ROLE erp_app");
      const [{ active }] = await w.q("SELECT row_security_active('public.factory_daybook_entries') AS active");
      const restricted = await w.q(linked, [w.companyId]);
      await w.q("RESET ROLE");
      expect(active).toBe(true);
      expect(restricted).toEqual(expected);

      // The stored bale ids follow an edited event: bale a goes back to the first event, bale e gets one.
      await w.q("UPDATE factory_daybook_entries SET meta_json = $2 WHERE id = $1", [
        second,
        JSON.stringify({ bales: [{ id: e }] }),
      ]);
      const edited = await w.q(linked, [w.companyId]);
      expect(edited).toEqual(await w.q(PARSE_EVERY_EVENT, [w.companyId]));
      expect(edited.find((row) => row.id === a)).toMatchObject({ created_by: "first" });
      expect(edited.find((row) => row.id === e)).toMatchObject({ event_id: second });
    }));
});
