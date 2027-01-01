import { and, eq } from "drizzle-orm";
import type { PoolClient } from "pg";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { erpUserPageAccess, FEATURE_KEYS } from "@shared/schema";
import { applyUserOverridesToErpPageKeys } from "@shared/userAccessOverrides";
import { effectiveErpPageKeys } from "../security/erpViewerPagePolicy";
import { getApplicableUserFeatureOverrides } from "../security/userFeatureOverrideReader";
import { connectorTransaction } from "./connectorTransaction";
import type { IsolatedGrant } from "./isolatedIdentity";

/** Reports whose page is not named by one of their own page rights. */
const REPORT_PAGES: Record<string, string> = {
  "erp.reports.analytics": "analytics",
  "erp.reports.financial-overview": "dashboard",
};

/** The ERP pages a connector page shows. None: only an administrator may read it. */
function erpPageKeys(pageId: string, features: readonly string[]): string[] {
  const own = features.filter((key) => key.startsWith("page_")).map((key) => key.slice("page_".length));
  return REPORT_PAGES[pageId] ? [...own, REPORT_PAGES[pageId]] : own;
}

/**
 * Whether the ERP menu gives this person every page the data belongs to: the
 * pages ticked for them, then their role's and individual adjustments. Same
 * rule as /api/my-erp-pages, read in the connector's own transaction.
 */
export async function mayOpenErpPage(
  client: PoolClient,
  person: { companyId: number; employeeId: string; role: string; grant: IsolatedGrant },
  page: { pageId: string; features: readonly string[] }
): Promise<boolean> {
  const { companyId, employeeId, role } = person;
  // Factory pages check their own list in businessPageAccess.ts.
  if (!person.grant.savedPages || !page.pageId.startsWith("erp.")) return true;
  if (hasRolePermission(role, "system.admin")) return true;
  const needed = erpPageKeys(page.pageId, page.features);
  if (!needed.length) return false;
  const tx = connectorTransaction(client);
  const saved = await tx
    .select({ key: erpUserPageAccess.pageKey })
    .from(erpUserPageAccess)
    .where(and(eq(erpUserPageAccess.companyId, companyId), eq(erpUserPageAccess.userId, employeeId)));
  const overrides = await getApplicableUserFeatureOverrides(companyId, role, employeeId, tx);
  const pages = effectiveErpPageKeys(
    role,
    saved.map((row) => row.key)
  );
  const open = applyUserOverridesToErpPageKeys(role, pages, overrides, FEATURE_KEYS);
  return needed.every((key) => open.includes(key));
}
