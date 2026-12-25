/** Posting in the parent company: only for the active company's own parent, with a checked membership. */
import { describe, expect, it, vi } from "vitest";

import {
  runWithVerifiedParentCompanyScope,
  runWithVerifiedPoParentScope,
} from "../server/services/security/parentCompanyPostingScope";
import { runWithCompanyRequestRuntimeContext } from "../server/services/security/companyRequestRuntimeContext";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { rowInserter } from "./helpers/insertRow";
import { whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

function inRequest<T>(w: FactoryWorld, companyId: number, run: () => Promise<T>): Promise<T> {
  const context = {
    userId: w.userId,
    companyId,
    authorizedCompanyIds: [],
    role: "Admin",
    developerBypass: false,
    method: "POST",
    path: "/api/po-import/import",
  };
  return runWithCompanyRequestRuntimeContext(context, () =>
    runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId, [], "active-company"), run)
  );
}

describe("posting in the parent company", () => {
  it("is refused for the company itself, a company that is not active, or an unknown one", async () => {
    await withFactoryWorld(
      async (w) => {
        const work = vi.fn(async () => "posted");
        const posting = (parent: number) =>
          inRequest(w, w.companyId, () => runWithVerifiedParentCompanyScope(parent, work));
        const edit = (active: number, subsidiary: number) =>
          inRequest(w, active, () => runWithVerifiedPoParentScope(subsidiary, work));
        for (const parent of [w.companyId, 0, 1.5])
          await expect(posting(parent)).rejects.toThrow("requires a distinct parent company");
        await expect(edit(w.companyId, w.companyId + 1)).rejects.toMatchObject({ status: 403 });
        await expect(edit(2147483000, 2147483000)).rejects.toMatchObject({ status: 404 });
        await asStoredEvidence(w, () =>
          w.q("UPDATE companies SET parent_company_id = id WHERE id = $1", [w.companyId])
        );
        await expect(edit(w.companyId, w.companyId)).rejects.toThrow("cannot be its own parent");
        expect(work).not.toHaveBeenCalled();
      },
      { companyType: "erp" }
    );
  });

  it("does not go ahead when the membership cannot be read, and runs once it can", async () => {
    await withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const parent = await insert("companies", { code: `${w.tag}P`, name: `${w.tag} parent`, company_type: "erp" });
        await insert("user_company_roles", { user_id: w.userId, company_id: parent, role: "Admin" });
        await w.q("UPDATE companies SET parent_company_id = $2 WHERE id = $1", [w.companyId, parent]);
        const work = vi.fn(async () => "posted");
        const posting = () => inRequest(w, w.companyId, () => runWithVerifiedParentCompanyScope(parent, work));
        const edit = () => inRequest(w, w.companyId, () => runWithVerifiedPoParentScope(w.companyId, work));
        for (const run of [posting, edit]) {
          await expect(whileFailing(w, /user_company_roles/, run)).rejects.toThrow();
          expect(work).not.toHaveBeenCalled();
        }
        expect(await posting()).toBe("posted");
        expect(await edit()).toBe("posted");
        expect(work).toHaveBeenLastCalledWith(parent);
      },
      { companyType: "erp" }
    );
  });
});
