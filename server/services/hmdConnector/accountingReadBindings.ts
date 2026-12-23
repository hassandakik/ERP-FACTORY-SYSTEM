import { readConnectorVoucher } from "./ledgerVoucher";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import { buildPermissionMap, canAccessModule, canSeeSensitiveField } from "../../lib/permissionHelpers";
import {
  readConnectorFxRate,
  readConnectorReconciliation,
  readConnectorTrialBalance,
} from "../accounting/connectorAccountingReadService";
import { readBoundedAccountStatementPage } from "../reportBuilder/source-engine/accountStatementSource";
import { applyUserFeatureOverrides, isUserOverrideEligibleRole } from "@shared/userAccessOverrides";
import { roleFeaturePermissions, userCompanyRoles, userFeatureOverrides, users } from "@shared/schema";
import type { AccountingBinding } from "hmd-system-connector/accounting";

const SYSTEM_ROLES = new Set(["Admin", "Developer", "Owner"]);
const NON_ERP_READ_ROLES = new Set(["POS", "Create Only"]);

type ConnectorActor = { employeeId: string };
type StatementRequest = {
  targetKind: "ledger" | "bank" | "customer" | "supplier";
  targetId: number;
  from: string;
  to: string;
  offset: number;
  limit: number;
};
type TrialBalanceRequest = { asOf: string };
type VoucherRequest = { voucherId: number };
type FxRequest = { fromCurrency: string; toCurrency: string; asOf: string };
type ReconciliationRequest = { statementLineId: number };

function asClient(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

function asTransaction(context: unknown): DbTransaction {
  return connectorTransaction(asClient(context));
}

function withRevision<T extends object>(value: T): T & { revision: string } {
  return {
    ...value,
    revision: `hmd-${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`,
  };
}

export async function authorizeAccounting(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  sensitiveKeys: readonly string[]
): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0) return false;
  const tx = asTransaction(context);
  const [membership] = await tx
    .select({ active: users.active, role: userCompanyRoles.role, posViewOnly: userCompanyRoles.posViewOnly })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actor.employeeId)))
    .for("share")
    .limit(1);
  if (!membership?.active || membership.posViewOnly || NON_ERP_READ_ROLES.has(membership.role)) return false;
  if (SYSTEM_ROLES.has(membership.role)) return true;
  const permissionRows = await tx
    .select({
      role: roleFeaturePermissions.role,
      featureKey: roleFeaturePermissions.featureKey,
      enabled: roleFeaturePermissions.enabled,
    })
    .from(roleFeaturePermissions)
    .where(and(eq(roleFeaturePermissions.companyId, companyId), eq(roleFeaturePermissions.role, membership.role)))
    .for("share");
  const overrides = isUserOverrideEligibleRole(membership.role)
    ? await tx
        .select({ featureKey: userFeatureOverrides.featureKey, enabled: userFeatureOverrides.enabled })
        .from(userFeatureOverrides)
        .where(and(eq(userFeatureOverrides.companyId, companyId), eq(userFeatureOverrides.userId, actor.employeeId)))
        .for("share")
    : [];
  const permissions = applyUserFeatureOverrides(
    buildPermissionMap(permissionRows, membership.role),
    membership.role,
    overrides
  );
  return (
    canAccessModule(membership.role, "mod_accounting", permissions) &&
    sensitiveKeys.every((key) => canSeeSensitiveField(membership.role, key, permissions))
  );
}

function sensitiveForStatement(request: StatementRequest): string {
  if (request.targetKind === "bank") return "fld_bank_balance";
  if (request.targetKind === "customer") return "fld_customer_balance";
  if (request.targetKind === "supplier") return "fld_supplier_balance";
  return "fld_account_balances";
}

export function createHmdAccountingReadBindings(input: { erpCommit: string }): readonly AccountingBinding<unknown>[] {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  const review = (key: string) => `erp-accounting-${key}-${input.erpCommit.slice(0, 12)}`;
  return [
    Object.freeze({
      key: "statement" as const,
      reviewId: review("statement"),
      authorize: (context: unknown, actor: ConnectorActor, companyId: number, request: StatementRequest) =>
        authorizeAccounting(context, actor, companyId, [sensitiveForStatement(request)]),
      read: async (context: unknown, _actor: ConnectorActor, companyId: number, request: StatementRequest) =>
        withRevision(await readBoundedAccountStatementPage(asTransaction(context), { ...request, companyId })),
    }),
    Object.freeze({
      key: "trial_balance" as const,
      reviewId: review("trial-balance"),
      authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
        authorizeAccounting(context, actor, companyId, [
          "fld_account_balances",
          "fld_bank_balance",
          "fld_customer_balance",
          "fld_supplier_balance",
        ]),
      read: async (context: unknown, _actor: ConnectorActor, companyId: number, request: TrialBalanceRequest) =>
        withRevision(await readConnectorTrialBalance(asTransaction(context), companyId, request.asOf)),
    }),
    Object.freeze({
      key: "voucher_read" as const,
      reviewId: review("voucher-read"),
      authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
        authorizeAccounting(context, actor, companyId, [
          "fld_account_balances",
          "fld_bank_balance",
          "fld_customer_balance",
          "fld_supplier_balance",
        ]),
      read: async (context: unknown, _actor: ConnectorActor, companyId: number, request: VoucherRequest) =>
        withRevision(await readConnectorVoucher(asTransaction(context), companyId, request.voucherId)),
    }),
    Object.freeze({
      key: "fx_rate_read" as const,
      reviewId: review("fx-rate-read"),
      authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
        authorizeAccounting(context, actor, companyId, []),
      read: async (context: unknown, _actor: ConnectorActor, companyId: number, request: FxRequest) =>
        withRevision(await readConnectorFxRate(asTransaction(context), companyId, request)),
    }),
    Object.freeze({
      key: "reconciliation_read" as const,
      reviewId: review("reconciliation-read"),
      authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
        authorizeAccounting(context, actor, companyId, ["fld_bank_balance"]),
      read: async (context: unknown, _actor: ConnectorActor, companyId: number, request: ReconciliationRequest) =>
        withRevision(await readConnectorReconciliation(asTransaction(context), companyId, request.statementLineId)),
    }),
  ] as readonly AccountingBinding<unknown>[];
}
