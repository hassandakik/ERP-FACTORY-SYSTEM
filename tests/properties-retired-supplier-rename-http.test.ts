/**
 * A supplier centralized into Properties (0039) stays fenced on what the
 * cutover depends on, but its name and contact details can be corrected from
 * the ERP supplier edit screen (0056). The edit screen sends every field.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("retired Properties supplier edits", () => {
  it("renames a retired supplier and still refuses identity changes", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const id = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email, opening_balance)
         VALUES ($1, $2::varchar, $2::text, '', '150.00') RETURNING id`,
        [w.companyId, `${w.tag}S1`]
      );
      // Rolled back with the world: mark this supplier as centralized.
      await w.q(
        `CREATE OR REPLACE FUNCTION public.properties_retired_supplier(sid integer)
         RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT sid = ${Number(id)} $$`
      );

      const s = (await w.agent.get(`/api/suppliers/${id}`)).body;
      const form = {
        code: String(s.code || ""),
        legalName: `${w.tag} Renamed`,
        email: "",
        phone: "+1 555",
        address: "",
        taxId: "",
        paymentTerms: "",
        openingBalance: String(s.openingBalance || "0.00"),
        active: Boolean(s.active),
        stockGroupId: s.stockGroupId ?? null,
      };
      const renamed = await w.agent.patch(`/api/suppliers/${id}`).send(form);
      expect(renamed.status, renamed.text).toBe(200);
      expect(renamed.body.legalName).toBe(`${w.tag} Renamed`);

      const recoded = await w.agent.patch(`/api/suppliers/${id}`).send({ ...form, code: `${w.tag}S9` });
      expect(recoded.status).toBe(409);
      expect(recoded.body.message).toBe("Centralized original supplier is historical only; use Properties identity");
    }));
});
