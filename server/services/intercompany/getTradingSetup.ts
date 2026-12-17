// Extracted from ./containerTradingImport.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  companies,
  intercompanyImportBatches,
  intercompanyRelationshipPolicies,
  ledgerAccounts,
  userCompanyRoles,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db, type DbTransaction } from "../../db";
import { finalizedStockItemId, verifiedStockRowKey } from "./destinationStockMapping";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../security/databaseScopeRuntimeContext";
import {
  getCompanyRequestRuntimeContext,
  runWithCompanyRequestRuntimeContext,
} from "../security/companyRequestRuntimeContext";
import { assert, TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import { resolveIntercompanyImportLines, type IntercompanyImportTxContext } from "./resolveIntercompanyImportLines";
import { defined } from "@shared/defined";
export {
  IMPORT_LOCK,
  validatedAccounts,
  assertUsdPair,
  type Policy,
  type IntercompanyImportTxContext,
} from "./resolveIntercompanyImportLines";

export function withinTrustedPair<T>(source: number, destinations: number[], operation: () => Promise<T>): Promise<T> {
  const scope = getDatabaseScopeRuntimeContext();
  if (scope?.kind === "tenant" && scope.companyId !== source) {
    throw new TradingImportError(403, "Company context differs from authenticated Properties company");
  }
  const execute = () =>
    runWithDatabaseScopeRuntimeContext(
      createTenantDatabaseScope(source, destinations, "authorized-companies"),
      operation
    );
  const request = getCompanyRequestRuntimeContext();
  if (!request) return execute();
  return runWithCompanyRequestRuntimeContext(
    {
      ...request,
      authorizedCompanyIds: [...new Set([...(request.authorizedCompanyIds ?? []), ...destinations])],
    },
    execute
  );
}

export async function eligibleDestinations(
  sourceCompanyId: number,
  userId: string,
  role: string,
  allowAdminImport = false
) {
  const [source] = await db.select().from(companies).where(eq(companies.id, sourceCompanyId));
  const adminImport = allowAdminImport && hasRolePermission(role, "company.admin");
  if (adminImport && (source?.companyType !== "properties" || !source.active)) {
    throw new TradingImportError(403, "Trading is available only from an active Properties company");
  }
  assert(
    source?.companyType === "properties" && source.active,
    "Trading is available only from an active Properties company"
  );
  assert(
    hasRolePermission(role, "company.owner_or_developer") || adminImport,
    "Only Owners and Developers, or authorized Admins, may import containers"
  );
  const memberships = await db.select().from(userCompanyRoles).where(eq(userCompanyRoles.userId, userId));
  if (
    adminImport &&
    !memberships.some((m) => m.companyId === sourceCompanyId && hasRolePermission(m.role, "company.admin"))
  ) {
    throw new TradingImportError(403, "An active Properties Admin assignment is required");
  }
  const ids = memberships
    .filter(
      (m) =>
        hasRolePermission(m.role, "company.owner_or_developer") ||
        (adminImport && hasRolePermission(m.role, "company.admin"))
    )
    .map((m) => m.companyId);
  const candidates = hasRolePermission(role, "system.developer")
    ? await db.select().from(companies).where(eq(companies.active, true))
    : await db
        .select()
        .from(companies)
        .where(and(eq(companies.active, true), inArray(companies.id, ids.length ? ids : [-1])));
  return candidates.filter((c) => c.id !== sourceCompanyId && c.companyType === "erp" && c.active);
}

export async function getTradingSetup(sourceCompanyId: number, userId: string, role: string) {
  const destinations = await eligibleDestinations(sourceCompanyId, userId, role, true);
  return withinTrustedPair(
    sourceCompanyId,
    destinations.map((c) => c.id),
    async () => {
      const companiesInView = [sourceCompanyId, ...destinations.map((c) => c.id)];
      const [accounts, suppliers, policies] = await Promise.all([
        db
          .select({
            id: ledgerAccounts.id,
            companyId: ledgerAccounts.companyId,
            code: ledgerAccounts.code,
            name: ledgerAccounts.name,
            accountType: ledgerAccounts.accountType,
          })
          .from(ledgerAccounts)
          .where(and(inArray(ledgerAccounts.companyId, companiesInView), isNull(ledgerAccounts.deletedAt))),
        db
          .select({
            id: companyScopedSuppliers.id,
            companyId: companyScopedSuppliers.companyId,
            legalName: companyScopedSuppliers.legalName,
            code: companyScopedSuppliers.code,
          })
          .from(companyScopedSuppliers)
          .where(
            and(
              inArray(companyScopedSuppliers.companyId, companiesInView),
              eq(companyScopedSuppliers.active, true),
              isNull(companyScopedSuppliers.deletedAt)
            )
          ),
        db
          .select()
          .from(intercompanyRelationshipPolicies)
          .where(
            and(
              eq(intercompanyRelationshipPolicies.sourceCompanyId, sourceCompanyId),
              eq(intercompanyRelationshipPolicies.relationshipType, "container_trade")
            )
          ),
      ]);
      if (hasRolePermission(role, "company.admin")) {
        const authorizedIds = new Set(destinations.map((destination) => destination.id));
        const enabled = policies.filter(
          (policy) => policy.tradeEnabled && authorizedIds.has(policy.destinationCompanyId)
        );
        const configuredIds = new Set(enabled.map((policy) => policy.destinationCompanyId));
        return {
          sourceCompanyId,
          destinations: destinations.filter((destination) => configuredIds.has(destination.id)),
          accounts: accounts.filter(
            (account) => account.companyId === sourceCompanyId || configuredIds.has(account.companyId)
          ),
          suppliers: suppliers.filter(
            (supplier) => supplier.companyId === sourceCompanyId || configuredIds.has(supplier.companyId)
          ),
          policies: enabled,
        };
      }
      return { sourceCompanyId, destinations, accounts, suppliers, policies };
    }
  );
}

export async function postIntercompanyImportTxStep1(tx: DbTransaction, ctx: IntercompanyImportTxContext) {
  const {
    plans,
    policies,
    preview,
    input,
    sourceCompanyId,
    userId,
    source,
    external,
    mappedAccounts,
    priorPos,
    plannedStock,
    createdStockItemIds,
  } = await resolveIntercompanyImportLines(tx, ctx);
  const plannedRows = new Map(plannedStock.assignments.map((row) => [row.key, row]));
  const mapped = plans.map((plan) => {
    const policy = defined(
      policies.find((p) => p.id === plan.relationshipId),
      `trading relationship ${plan.relationshipId}`
    );
    const items = plan.lines.map((line) => {
      const verified = plannedRows.get(verifiedStockRowKey(plan.containerNumber, line.rowNum));
      assert(
        verified && verified.destinationCompanyId === policy.destinationCompanyId,
        "Verified stock row is missing"
      );
      return {
        line,
        sourceItemId: verified.sourceItemId,
        destItemId: finalizedStockItemId(verified, createdStockItemIds),
        destinationItemAutoCreated: Boolean(verified.creationKey),
      };
    });
    return {
      plan,
      policy,
      items,
      accounts: defined(mappedAccounts.get(policy.id), `mapped accounts for relationship ${policy.id}`),
    };
  });
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ file: preview.sha256, input }))
    .digest("hex");
  const [batch] = await tx
    .insert(intercompanyImportBatches)
    .values({
      sourceCompanyId,
      fileName: preview.fileName,
      fileSha256: preview.sha256,
      requestFingerprint: fingerprint,
      state: "pending",
      createdBy: userId,
    })
    .returning();
  const usedNumbers = new Set(priorPos.map((p) => p.companyId + ":" + p.poNumber));
  return {
    batch,
    createdStockItemIds,
    external,
    input,
    mapped,
    plannedStock,
    preview,
    source,
    sourceCompanyId,
    usedNumbers,
    userId,
  };
}

export function postIntercompanyImportTxStep2() {
  const results: Array<{
    containerNumber: string;
    containerId: number;
    destinationCompanyId: number;
    sourcePoIds: number[];
    destinationPoId: number;
    tradeId: number;
    landedTotal: string;
  }> = [];
  return { results };
}
