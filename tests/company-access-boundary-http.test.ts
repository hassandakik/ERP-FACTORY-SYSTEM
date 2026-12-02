/**
 * The company access boundary over HTTP: an Admin of one company cannot read
 * another company's vouchers (direct or All Daybook detail), cannot list them
 * in All Daybook by naming that company, cannot export its monthly Net
 * Position, read its payroll runs or its accounts for a transfer, while the
 * same reads of the user's own company succeed. Role and Developer-scope
 * resolution are unit-tested in tests/phase33e-company-access-boundary.test.ts
 * and the GIT report scope in tests/git-helpers-scope-and-enrichment.test.ts.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

async function voucher(w: FactoryWorld, companyId: number, number: string) {
  return w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
     VALUES ($1, $2, 'Journal', '2026-11-10', '0') RETURNING id`,
    [companyId, number]
  );
}

describe("company access boundary over HTTP", () => {
  it("refuses another company's records on every cross-company read path", () =>
    withFactoryWorld(async (w) => {
      const foreign = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
        [`${w.tag}B`]
      );
      const own = await voucher(w, w.companyId, `${w.tag}-OWN`);
      const theirs = await voucher(w, foreign, `${w.tag}-THEIRS`);

      // Refused either by the boundary (403) or by direct-id isolation, which
      // does not even confirm the record exists (404); nothing of it leaks.
      const refused = (res: { status: number; text: string }, label: string) => {
        expect([403, 404], `${label}: ${res.text}`).toContain(res.status);
        expect(res.text).not.toContain(`${w.tag}-THEIRS`);
      };
      refused(await w.agent.get(`/api/vouchers/${theirs}`), "voucher");
      expect((await w.agent.get(`/api/vouchers/${own}`)).status).toBe(200);

      refused(await w.agent.get(`/api/global/transactions/${theirs}/detail`), "All Daybook detail");
      expect((await w.agent.get(`/api/global/transactions/${own}/detail`)).status).toBe(200);

      const listed = await w.agent
        .get("/api/global/transactions")
        .query({ companyIds: String(foreign), includeFactory: "true", startDate: "2026-11-01", endDate: "2026-11-30" });
      expect(listed.status, listed.text).toBe(200);
      expect(listed.text).not.toContain(`${w.tag}-THEIRS`);

      for (const path of [
        `/api/reports/net-position-monthly-excel?companyId=${foreign}`,
        `/api/payroll/runs?companyId=${foreign}`,
        `/api/company-accounts/${foreign}`,
      ]) {
        refused(await w.agent.get(path), path);
      }
      expect((await w.agent.get(`/api/payroll/runs?companyId=${w.companyId}`)).status).toBe(200);
    }));
});
