import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { getOrCreateLegacyPoAccount, findLegacyPoAccount, legacyPoAccountCode } from "../server/services/intercompany/legacyPoAccountIdentity";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";

describe("legacy intercompany purchase-order account identity", () => {
  it("reuses an audited legacy receivable after both the ledger and counterparty are renamed", () =>
    withFactoryWorld(async (w) => {
      const oldChildName = w.tag + " Sub";
      const childId = await w.one("INSERT INTO companies (code, name, company_type, base_currency, parent_company_id) VALUES ($1, $2, 'erp', 'USD', $3) RETURNING id", [w.tag + "S", oldChildName, w.companyId]);
      const ledgerId = await w.one("INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'LEGACY-TEST', $2, 'Asset') RETURNING id", [w.companyId, oldChildName + " Credit"]);
      const rename = await w.agent.put(`/api/ledger-accounts/${ledgerId}`).send({ name: "Renamed receivable" });
      expect(rename.status, rename.text).toBe(200);
      await w.q("UPDATE companies SET name = $1 WHERE id = $2", [w.tag + " renamed", childId]);
      await w.q("INSERT INTO audit_log (user_id, username, company_id, action, table_name, record_id, changes) VALUES ($1, $2, $3, 'update', 'companies', $3, $4::jsonb)", [w.userId, w.username, childId, JSON.stringify({ name: { old: oldChildName, new: w.tag + " renamed" } })]);
      await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(w.companyId), async () => {
        expect((await db.transaction((tx) => getOrCreateLegacyPoAccount(tx, w.companyId, childId, "receivable"))).id).toBe(ledgerId);
        expect((await findLegacyPoAccount(db, w.companyId, childId, "receivable"))?.id).toBe(ledgerId);
        expect(await w.q("SELECT id FROM ledger_accounts WHERE company_id = $1 AND code = $2", [w.companyId, legacyPoAccountCode("receivable", childId)])).toHaveLength(0);
      });
    }));

  it("uses a counterparty ID for new accounts and refuses unrelated companies", () =>
    withFactoryWorld(async (w) => {
      const child = await w.one("INSERT INTO companies (code, name, company_type, base_currency, parent_company_id) VALUES ($1, $2, 'erp', 'USD', $3) RETURNING id", [w.tag+"N", w.tag+" New", w.companyId]);
      const unrelated = await w.one("INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1, $2, 'erp', 'USD') RETURNING id", [w.tag+"U", w.tag+" Unrelated"]);
      await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(w.companyId), async () => {
        const created = await db.transaction((tx) => getOrCreateLegacyPoAccount(tx, w.companyId, child, "receivable"));
        expect(created.code).toBe(legacyPoAccountCode("receivable", child));
        await w.q("UPDATE ledger_accounts SET name = 'New ledger name' WHERE id = $1", [created.id]);
        await w.q("UPDATE companies SET name = $1 WHERE id = $2", [w.tag+" Other label", child]);
        expect((await db.transaction((tx) => getOrCreateLegacyPoAccount(tx, w.companyId, child, "receivable"))).id).toBe(created.id);
        await expect(findLegacyPoAccount(db, w.companyId, unrelated, "receivable")).rejects.toThrow("explicit parent");
      });
    }));
});
