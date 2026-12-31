/**
 * Special rules belong to a company, not to its number (migration 0135):
 * existing companies keep exactly the rules their numbers used to give them,
 * a new company is ordinary whatever number it gets, and only a Developer (or
 * Owner) can switch a rule, only where it can work.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { hasCompanyRule, switchableCompanyRules, type CompanyRules } from "@shared/companyRules";
import { showsErpPositionComparison } from "@shared/erpPositionComparisonScope";
import { showVoucherNoteItems } from "@shared/voucherNoteItems";
import { companyHasRule, companyRules } from "../server/services/company-rules/companyRuleRegistry";
import { loadCompanyRules } from "../server/services/company-rules/loadCompanyRules";
import { isGoldenCoastCompany } from "../server/services/sp/goldenCoastCompany";
import { db } from "../server/db";
import { LIVE_COMPANY_RULES, useLiveCompanyRules, useNoCompanyRules } from "./helpers/companyRulesFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

const LIVE_TYPES: Record<number, string> = {
  1: "erp",
  7: "erp",
  8: "erp",
  9: "erp",
  12: "factory",
  13: "properties",
  17: "erp",
  19: "erp",
};

beforeEach(() => useLiveCompanyRules());
afterAll(() => closeTestServer());

const savedRules = async (w: FactoryWorld, id: number) =>
  (await w.q<{ special_rules: CompanyRules }>("SELECT special_rules FROM companies WHERE id = $1", [id]))[0]
    .special_rules;

async function capitalAccount(w: FactoryWorld, companyId: number, subType: string) {
  await w.q(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type)
     VALUES ($1, $2::varchar, $2::text, 'Equity', $2::varchar)`,
    [companyId, subType]
  );
}

describe("migration 0135", () => {
  it("gives the live companies the rules their numbers had, and no other company any", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        "ALTER TABLE companies DROP COLUMN special_rules, DROP COLUMN partner_name, DROP COLUMN partner_name_ar"
      );
      for (const [id, type] of Object.entries(LIVE_TYPES)) {
        await w.q(
          `INSERT INTO companies (id, code, name, company_type) VALUES ($1::int, 'LIVE' || $1, 'Live ' || $1, $2)
             ON CONFLICT (id) DO UPDATE SET company_type = EXCLUDED.company_type`,
          [id, type]
        );
      }
      await w.q("SELECT setval(pg_get_serial_sequence('companies', 'id'), (SELECT max(id) FROM companies))");
      const add = (code: string, type: string) =>
        w.one("INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, $2) RETURNING id", [
          w.tag + code,
          type,
        ]);
      const goldenCoast = await add("GC", "supplier_partner");
      const otherPartner = await add("SP", "supplier_partner");
      for (const role of ["gc_partner_capital", "gc_owner_capital"]) await capitalAccount(w, goldenCoast, role);
      await capitalAccount(w, otherPartner, "gc_partner_capital");

      await w.client.query(readFileSync("migrations/0135_company_special_rules.sql", "utf8"));

      for (const [id, rules] of Object.entries(LIVE_COMPANY_RULES)) {
        const extra = LIVE_TYPES[Number(id)] === "factory" ? { hmd16_waste_codes: true } : {};
        expect(await savedRules(w, Number(id)), `company ${id}`).toEqual({ ...rules, ...extra });
      }
      expect(await savedRules(w, goldenCoast)).toEqual({ golden_coast: true });
      expect(await savedRules(w, otherPartner)).toEqual({});
      const [names] = await w.q("SELECT partner_name, partner_name_ar FROM companies WHERE id = 1");
      expect(names).toEqual({ partner_name: "Hassan", partner_name_ar: "حسن" });
    }));

  it("leaves a number alone when it belongs to another type of company", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        "ALTER TABLE companies DROP COLUMN special_rules, DROP COLUMN partner_name, DROP COLUMN partner_name_ar"
      );
      await w.q(
        `INSERT INTO companies (id, code, name, company_type) VALUES (1, 'ONE', 'One', 'retail')
           ON CONFLICT (id) DO UPDATE SET company_type = 'retail'`
      );
      await w.client.query(readFileSync("migrations/0135_company_special_rules.sql", "utf8"));
      expect(await savedRules(w, 1)).toEqual({});
    }));
});

describe("a new company", () => {
  it("has no special rule, whatever its number", () => {
    useNoCompanyRules();
    for (const id of Object.keys(LIVE_TYPES).map(Number)) {
      const company = { companyType: "erp", specialRules: companyRules(id) };
      expect(showsErpPositionComparison(company)).toBe(true);
      expect(companyHasRule(id, "gc_lshi_position")).toBe(false);
      expect(showVoucherNoteItems(company, "Debit Note")).toBe(false);
      expect(showVoucherNoteItems(company, "Credit Note")).toBe(true);
    }
  });

  it("can switch only the rules any company of its type can use", () => {
    expect(switchableCompanyRules({ companyType: "erp", specialRules: {} })).toEqual(["debit_note_items"]);
    expect(switchableCompanyRules({ companyType: "supplier_partner", specialRules: {} })).toEqual(["golden_coast"]);
    expect(switchableCompanyRules({ companyType: "factory", specialRules: {} })).toEqual(["hmd16_waste_codes"]);
    expect(switchableCompanyRules({ companyType: "retail" })).toEqual([]);
    // A rule that was switched off stays on the list, so it can be switched on again.
    expect(switchableCompanyRules({ companyType: "erp", specialRules: { gc_lshi_position: false } })).toEqual([
      "gc_lshi_position",
      "debit_note_items",
    ]);
  });

  it("is not Golden Coast until the module is on, even with the capital accounts", () =>
    withFactoryWorld(
      async (w) => {
        for (const role of ["gc_partner_capital", "gc_owner_capital"]) await capitalAccount(w, w.companyId, role);
        await loadCompanyRules();
        expect(await isGoldenCoastCompany(db, w.companyId)).toBe(false);
        const refused = await w.agent.get("/api/sp/setup/golden-coast/status");
        expect(refused.status, refused.text).toBe(409);
        expect(refused.body.code).toBe("GC_MODULE_OFF");

        await w.q(`UPDATE companies SET special_rules = '{"golden_coast": true}' WHERE id = $1`, [w.companyId]);
        await loadCompanyRules();
        expect(await isGoldenCoastCompany(db, w.companyId)).toBe(true);
      },
      { companyType: "supplier_partner" }
    ));
});

describe("changing a company's settings", () => {
  const erpWorld = (work: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(work, { companyType: "erp" });

  it("lets a Developer switch a rule, which applies at once and reaches the client", () =>
    erpWorld(async (w) => {
      const developer = await w.agentFor("Developer");
      const saved = await developer
        .patch(`/api/companies/${w.companyId}`)
        .send({ specialRules: { debit_note_items: true } });
      expect(saved.status, saved.text).toBe(200);
      expect(await savedRules(w, w.companyId)).toEqual({ debit_note_items: true });
      expect(companyHasRule(w.companyId, "debit_note_items")).toBe(true);
      const mine = await developer.get("/api/user/companies");
      const company = mine.body.find((row: { companyId: number }) => row.companyId === w.companyId);
      expect(hasCompanyRule(company, "debit_note_items")).toBe(true);
    }));

  it("refuses an Admin, a rule of another company and an unknown rule", () =>
    erpWorld(async (w) => {
      const developer = await w.agentFor("Developer");
      const send = (specialRules: object, agent = developer) =>
        agent.patch(`/api/companies/${w.companyId}`).send({ specialRules });
      expect((await send({ debit_note_items: true }, w.agent)).status).toBe(403);
      expect((await send({ gc_lshi_position: true })).status).toBe(400);
      expect((await send({ made_up: true })).status).toBe(400);
      expect(await savedRules(w, w.companyId)).toEqual({});
    }));

  it("keeps the module on while a company posts through Golden Coast accounts", () =>
    withFactoryWorld(
      async (w) => {
        await w.q(`UPDATE companies SET special_rules = '{"golden_coast": true}' WHERE id = $1`, [w.companyId]);
        for (const role of ["gc_partner_capital", "gc_owner_capital"]) await capitalAccount(w, w.companyId, role);
        const developer = await w.agentFor("Developer");
        const refused = await developer
          .patch(`/api/companies/${w.companyId}`)
          .send({ specialRules: { golden_coast: false } });
        expect(refused.status).toBe(409);
        expect(await savedRules(w, w.companyId)).toEqual({ golden_coast: true });
      },
      { companyType: "supplier_partner" }
    ));

  it("saves a trimmed partner name for an Admin, and empties it again", () =>
    erpWorld(async (w) => {
      const name = async (partnerName: string) => {
        const saved = await w.agent.patch(`/api/companies/${w.companyId}`).send({ partnerName });
        expect(saved.status, saved.text).toBe(200);
        return saved.body.partnerName;
      };
      expect(await name("  Ali ")).toBe("Ali");
      expect(await name("  ")).toBeNull();
    }));
});
