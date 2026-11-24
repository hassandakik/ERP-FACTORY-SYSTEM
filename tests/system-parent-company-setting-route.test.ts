/**
 * Regression: Settings > System tools "Master parent company" saves with
 * POST /api/system/parent-company { parentCompanyId } (SystemToolsTab.tsx).
 * Setting a company must persist, limited to companies the user can reach and
 * to canonical ids; null still clears it.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("POST /api/system/parent-company", () => {
  it("sets an accessible parent company, refuses unreachable or non-canonical ids, and clears with null", async () => {
    await withFactoryWorld(async (w) => {
      const addCompany = (code: string) =>
        w.one(
          `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
          [code]
        );
      const sibling = await addCompany(`${w.tag}S`);
      // Global maintenance routes are Developer-only; Developers reach every company.
      await w.setRole("Developer");
      expect((await w.agent.post("/api/auth/set-company").send({ companyId: w.companyId })).status).toBe(200);
      const missing = (await w.one(`SELECT COALESCE(MAX(id), 0) + 1000 AS id FROM companies`)) as number;
      const stored = async () =>
        (await w.q<{ value: string | null }>(`SELECT value FROM system_settings WHERE key = 'parentCompanyId'`))[0]
          ?.value ?? null;

      const set = await w.agent.post("/api/system/parent-company").send({ parentCompanyId: sibling });
      expect(set.status, set.text).toBe(200);
      expect(set.body).toEqual({ success: true, parentCompanyId: sibling });
      expect(await stored()).toBe(String(sibling));
      expect((await w.agent.get("/api/system/parent-company")).body).toEqual({ parentCompanyId: sibling });

      const denied = await w.agent.post("/api/system/parent-company").send({ parentCompanyId: missing });
      expect(denied.status, denied.text).toBe(403);
      for (const bad of [`${w.companyId}junk`, "1e2", 0, -1, 1.5]) {
        const res = await w.agent.post("/api/system/parent-company").send({ parentCompanyId: bad });
        expect(res.status, `${bad}: ${res.text}`).toBe(400);
      }
      // The old client body ({ companyId }) was refused or silently cleared the setting; it never saves.
      expect(
        (await w.agent.post("/api/system/parent-company").send({ companyId: sibling })).status
      ).toBeGreaterThanOrEqual(400);
      expect((await w.agent.post("/api/system/parent-company").send({ companyId: w.companyId })).status).toBe(400);
      expect(await stored()).toBe(String(sibling));

      const cleared = await w.agent.post("/api/system/parent-company").send({ parentCompanyId: null });
      expect(cleared.status, cleared.text).toBe(200);
      expect(cleared.body).toEqual({ success: true, parentCompanyId: null });
      expect(await stored()).toBeNull();
    });
  });
});
