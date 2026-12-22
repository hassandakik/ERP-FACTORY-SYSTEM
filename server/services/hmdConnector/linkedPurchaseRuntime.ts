import { requirePresent } from "../../lib/requirePresent";
import { workbookPreview } from "./linkedWorkbook";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import {
  companies,
  containers,
  intercompanyImportBatches,
  intercompanyRelationshipPolicies,
  ledgerAccounts,
  stockItemCodeAliases,
  stockItems,
  userCompanyRoles,
  users,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../db";
import { planDestinationStockMapping } from "../intercompany/destinationStockMapping";
import { validatedAccounts } from "../intercompany/getTradingSetup";
import {
  normalizedName,
  validateWorkbookSelections,
  type IntercompanyImportInput,
  type WorkbookPreview,
} from "../intercompany/container-trading-workbook/containerTradingWorkbook";
import type { LinkedPurchaseRequest, PurchaseDocument } from "hmd-system-connector/purchasing";

type ConnectorActor = { employeeId: string };
export type PurchaseSource = { request: LinkedPurchaseRequest; document: PurchaseDocument; fileSha256: string };
export type RuntimePlan = {
  preview: WorkbookPreview;
  input: IntercompanyImportInput;
  policy: typeof intercompanyRelationshipPolicies.$inferSelect;
  source: typeof companies.$inferSelect;
  destination: typeof companies.$inferSelect;
  external: typeof companyScopedSuppliers.$inferSelect;
  destinationSupplier: typeof companyScopedSuppliers.$inferSelect;
  accounts: ReturnType<typeof validatedAccounts>;
  importPlans: ReturnType<typeof validateWorkbookSelections>;
  mappings: ReturnType<typeof planDestinationStockMapping>["assignments"];
};
function permittedRole(role: string): boolean {
  return hasRolePermission(role, "company.owner_or_developer") || hasRolePermission(role, "company.admin");
}
async function activeMemberships(database: DbTransaction, actor: ConnectorActor, companyIds: number[]) {
  const rows = await database
    .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role, active: users.active })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.userId, actor.employeeId), inArray(userCompanyRoles.companyId, companyIds)))
    .for("share");
  return rows.filter((row) => row.active && permittedRole(row.role));
}

export async function authorizeLinkedImportTx(
  database: DbTransaction,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest
): Promise<boolean> {
  if (!actor?.employeeId || sourceCompanyId === request.destinationCompanyId) return false;
  if (!(await hasBothRoles(database, actor, sourceCompanyId, request))) return false;
  const pair = await database
    .select({
      id: companies.id,
      type: companies.companyType,
      active: companies.active,
      currency: companies.baseCurrency,
    })
    .from(companies)
    .where(inArray(companies.id, [sourceCompanyId, request.destinationCompanyId]))
    .for("share");
  const source = pair.find((row) => row.id === sourceCompanyId),
    destination = pair.find((row) => row.id === request.destinationCompanyId);
  if (
    !source?.active ||
    source.type !== "properties" ||
    !destination?.active ||
    destination.type !== "erp" ||
    source.currency !== "USD" ||
    destination.currency !== "USD"
  )
    return false;
  const [policy] = await database
    .select({ id: intercompanyRelationshipPolicies.id })
    .from(intercompanyRelationshipPolicies)
    .where(
      and(
        eq(intercompanyRelationshipPolicies.sourceCompanyId, sourceCompanyId),
        eq(intercompanyRelationshipPolicies.destinationCompanyId, request.destinationCompanyId),
        eq(intercompanyRelationshipPolicies.relationshipType, "container_trade"),
        eq(intercompanyRelationshipPolicies.tradeEnabled, true)
      )
    )
    .limit(1);
  return Boolean(policy);
}
export async function runtimePlan(
  database: DbTransaction,
  actor: ConnectorActor,
  sourceCompanyId: number,
  { request, document, fileSha256 }: PurchaseSource
): Promise<RuntimePlan | null> {
  if (!(await authorizeLinkedImportTx(database, actor, sourceCompanyId, request))) return null;
  const parties = await purchaseParties(database, sourceCompanyId, request, document);
  if (!parties) return null;
  const { policy, source, destination, external, destinationSupplier } = parties;
  const accounts = validatedAccounts(
    policy,
    await database
      .select()
      .from(ledgerAccounts)
      .where(
        and(
          inArray(ledgerAccounts.companyId, [sourceCompanyId, request.destinationCompanyId]),
          isNull(ledgerAccounts.deletedAt)
        )
      )
      .for("share")
  );
  if (accounts.purchase === accounts.cogs) return null;
  const preview = workbookPreview(request, document, fileSha256);
  const input: IntercompanyImportInput = {
    externalSupplierId: request.externalSupplierId,
    importDate: request.importDate,
    selections: [
      {
        containerNumber: request.containerNumber,
        relationshipId: policy.id,
        chargesConfirmed: new Decimal(document.chargesTotal).isPositive(),
        chargeEvidenceReference: `HMD synthetic workbook SHA-256 ${preview.sha256}`,
      },
    ],
  };
  const importPlans = validateWorkbookSelections(preview, input);
  const stockPlan = await mapPurchaseItems(database, sourceCompanyId, request, importPlans);
  if (!stockPlan) return null;
  const [duplicateBatch] = await database
    .select({ id: intercompanyImportBatches.id })
    .from(intercompanyImportBatches)
    .where(
      and(
        eq(intercompanyImportBatches.sourceCompanyId, sourceCompanyId),
        eq(intercompanyImportBatches.fileSha256, preview.sha256)
      )
    )
    .limit(1);
  const [duplicateContainer] = await database
    .select({ id: containers.id })
    .from(containers)
    .where(sql`UPPER(BTRIM(${containers.containerNumber}))=UPPER(BTRIM(${request.containerNumber}))`)
    .limit(1);
  if (duplicateBatch || duplicateContainer) return null;
  return {
    preview,
    input,
    policy,
    source,
    destination,
    external,
    destinationSupplier,
    accounts,
    importPlans,
    mappings: stockPlan.assignments,
  };
}
async function hasBothRoles(
  database: DbTransaction,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest
) {
  const memberships = await activeMemberships(database, actor, [sourceCompanyId, request.destinationCompanyId]);
  if (
    !memberships.some((row) => row.companyId === sourceCompanyId) ||
    !memberships.some((row) => row.companyId === request.destinationCompanyId)
  )
    return false;
  return true;
}
async function purchaseParties(
  database: DbTransaction,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest,
  document: PurchaseDocument
) {
  const [policy] = await database
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(
      and(
        eq(intercompanyRelationshipPolicies.sourceCompanyId, sourceCompanyId),
        eq(intercompanyRelationshipPolicies.destinationCompanyId, request.destinationCompanyId),
        eq(intercompanyRelationshipPolicies.relationshipType, "container_trade"),
        eq(intercompanyRelationshipPolicies.tradeEnabled, true)
      )
    )
    .for("share")
    .limit(1);
  if (!policy?.destinationSupplierId) return null;
  const [source] = await database.select().from(companies).where(eq(companies.id, sourceCompanyId)).for("share");
  const [destination] = await database
    .select()
    .from(companies)
    .where(eq(companies.id, request.destinationCompanyId))
    .for("share");
  const [external] = await database
    .select()
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.id, request.externalSupplierId),
        eq(companyScopedSuppliers.companyId, sourceCompanyId),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
    .for("share");
  const [destinationSupplier] = await database
    .select()
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.id, requirePresent(policy.destinationSupplierId)),
        eq(companyScopedSuppliers.companyId, request.destinationCompanyId),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
    .for("share");
  if (
    !source ||
    !destination ||
    !external ||
    !destinationSupplier ||
    normalizedName(external.code) !== normalizedName(document.supplierCode) ||
    normalizedName(destinationSupplier.legalName) !== normalizedName(source.name)
  )
    return null;
  return { policy, source, destination, external, destinationSupplier };
}
async function mapPurchaseItems(
  database: DbTransaction,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest,
  importPlans: RuntimePlan["importPlans"]
) {
  const scopeIds = [sourceCompanyId, request.destinationCompanyId];
  const items = await database.select().from(stockItems).where(inArray(stockItems.companyId, scopeIds)).for("share");
  const aliases = await database
    .select()
    .from(stockItemCodeAliases)
    .where(inArray(stockItemCodeAliases.companyId, scopeIds))
    .for("share");
  const stockPlan = planDestinationStockMapping({
    sourceCompanyId,
    items,
    aliases,
    allowedDestinationIds: [request.destinationCompanyId],
    lines: importPlans[0].lines.map((line) => ({
      containerNumber: request.containerNumber,
      destinationCompanyId: request.destinationCompanyId,
      rowNum: line.rowNum,
      barcode: line.barcode,
      itemName: line.itemName,
    })),
  });
  if (
    stockPlan.sourceCreations.length ||
    stockPlan.creations.length ||
    stockPlan.assignments.some((row) => !row.destinationItemId || row.sourceItemId <= 0)
  )
    return null;
  return stockPlan;
}
