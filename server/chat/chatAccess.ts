/**
 * What the chat assistant may read for the signed-in user (audit SEC-05).
 *
 * The assistant answers from the same data the ERP pages show, so it applies
 * the same gates the routes apply:
 *   - POS users are kept out of company-wide ERP data (the report, ledger and
 *     inventory routes are requireNonPOS); they get general answers only;
 *   - cost, profit and margin figures need the `fld_cost_price` field
 *     permission and no `sales_profit_cost` restriction on the user, the rule
 *     the sales-voucher view and the retail return/cancellation routes use;
 *   - reading or editing source code needs the Developer role.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request } from "express";
import { eq } from "drizzle-orm";
import { users } from "@shared/schema";

import { db } from "../db";
import { hasCompanyFeaturePermissions } from "../lib/permissionMiddleware";
import { getActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";
import { redactCostFields } from "./chatRedaction";

export interface ChatAccess {
  role: string;
  /** Company ERP data (context, reports, lookups, drafts). */
  erpData: boolean;
  /** Cost, profit, margin and stock-at-cost figures. */
  showCosts: boolean;
  /** Source-code read/edit intents (also gated by the code-agent switch). */
  codeAgent: boolean;
}

export const NO_CHAT_DATA_ACCESS: ChatAccess = { role: "", erpData: false, showCosts: false, codeAgent: false };

export function chatAccessFor(input: {
  role: string;
  hasCostPermission: boolean;
  hiddenErpCostFields: readonly string[];
}): ChatAccess {
  const erpData = input.role !== "" && !hasRolePermission(input.role, "pos.terminal");
  return {
    role: input.role,
    erpData,
    showCosts: erpData && input.hasCostPermission && !input.hiddenErpCostFields.includes("sales_profit_cost"),
    codeAgent: hasRolePermission(input.role, "system.developer"),
  };
}

/** Resolve the caller's chat access from canonical role and permission storage; fails closed. */
export async function resolveChatAccess(req: Request): Promise<ChatAccess> {
  try {
    const context = await getActiveCompanyPermissionContext(req);
    const hasCostPermission = await hasCompanyFeaturePermissions(req, ["fld_cost_price"]);
    const [user] = await db
      .select({ hiddenErpCostFields: users.hiddenErpCostFields })
      .from(users)
      .where(eq(users.id, context.userId))
      .limit(1);
    return chatAccessFor({
      role: context.role,
      hasCostPermission,
      hiddenErpCostFields: user?.hiddenErpCostFields ?? [],
    });
  } catch {
    return NO_CHAT_DATA_ACCESS;
  }
}

/**
 * The intent the chat actually runs: without ERP data access every question is
 * answered as general knowledge (no company data is loaded or sent), and code
 * intents need both the code-agent switch and the Developer role.
 */
export function effectiveChatIntent<T extends string>(classified: T, access: ChatAccess, codeAgentEnabled: boolean) {
  if (!access.erpData) return "general_knowledge" as const;
  if ((classified === "code_read" || classified === "code_edit") && !(codeAgentEnabled && access.codeAgent)) {
    return "general_knowledge" as const;
  }
  return classified;
}

const READ_RESULT_FIELDS = [
  "dataQueryResult",
  "accountQueryResult",
  "voucherSearchResults",
  "stockItemDraft",
  "priceUpdateDraft",
] as const;

/** Remove cost figures from the data-tool results returned to a user without cost visibility. */
export function applyChatAccessToResult<T extends Partial<Record<(typeof READ_RESULT_FIELDS)[number], unknown>>>(
  result: T,
  access: ChatAccess
): T {
  if (access.showCosts) return result;
  const out = { ...result };
  for (const field of READ_RESULT_FIELDS) {
    if (out[field] !== undefined) out[field] = redactCostFields(out[field]) as T[typeof field];
  }
  return out;
}
