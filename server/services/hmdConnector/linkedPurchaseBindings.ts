import { requirePresent } from "../../lib/requirePresent";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import {
  companies,
  containers,
  intercompanyImportBatches,
  intercompanyRelationshipPolicies,
  intercompanyTrades,
  ledgerAccounts,
  poLineItems,
  purchaseOrders,
  stockItemCodeAliases,
  stockItems,
  userCompanyRoles,
  users,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../db";
import { planDestinationStockMapping } from "../intercompany/destinationStockMapping";
import { IMPORT_LOCK, validatedAccounts, type IntercompanyImportTxContext } from "../intercompany/getTradingSetup";
import {
  normalizedName,
  validateWorkbookSelections,
  type IntercompanyImportInput,
  type WorkbookPreview,
} from "../intercompany/container-trading-workbook/containerTradingWorkbook";
import { postIntercompanyImportTx } from "../intercompany/containerTradingImport";
import type {
  BlockedPurchasePlan,
  LinkedPurchasePlan,
  LinkedPurchaseRequest,
  LinkedPurchasingServices,
  PurchaseDocument,
  ReadyLinkedPurchasePlan,
} from "hmd-system-connector/purchasing";

type ConnectorActor = { employeeId: string };
type RuntimePlan = {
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

function tx(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return connectorTransaction(context as PoolClient);
}

function permittedRole(role: string): boolean {
  return hasRolePermission(role, "company.owner_or_developer") || hasRolePermission(role, "company.admin");
}

function blocked(row: number, code: string): BlockedPurchasePlan {
  return { status: "blocked", issues: [{ row, code: code as BlockedPurchasePlan["issues"][number]["code"] }] };
}

function stableRevision(value: unknown): string {
  const stable = (child: unknown): unknown => {
    if (Array.isArray(child)) return child.map(stable);
    if (child && typeof child === "object") {
      return Object.fromEntries(
        Object.entries(child as Record<string, unknown>)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, item]) => [key, stable(item)])
      );
    }
    return child;
  };
  return `hmd-linked-${createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex")}`;
}

function fileDigests(fileSha256: string) {
  const sha = Buffer.from(fileSha256, "base64url");
  if (sha.length !== 32) throw new Error("Invalid HMD linked workbook digest");
  return {
    sha256: sha.toString("hex"),
    // The connector vault exposes the immutable SHA-256 rather than the source
    // bytes. Derive the legacy duplicate key from that file identity so two
    // different workbooks with the same normalized rows remain distinguishable.
    md5: createHash("md5").update(sha).digest("hex"),
  };
}

function workbookPreview(
  request: LinkedPurchaseRequest,
  document: PurchaseDocument,
  fileSha256: string
): WorkbookPreview {
  if (new Decimal(document.charges.otherCharges).gt(0)) {
    throw new Error("Linked purchase other charges are not supported by the canonical workbook service");
  }
  const digests = fileDigests(fileSha256);
  const sourceOrders = [...new Set(document.items.map((line) => line.poNumber))];
  return {
    fileName: `hmd-linked-${digests.sha256.slice(0, 24)}.xlsx`,
    sha256: digests.sha256,
    md5: digests.md5,
    rowCount: document.items.length + 1,
    containers: [
      {
        containerNumber: request.containerNumber,
        supplierCode: document.supplierCode,
        itemsCount: document.items.length,
        posCount: sourceOrders.length,
        itemsTotal: Number(document.itemsTotal),
        charges: {
          freight: Number(document.charges.freight),
          surcharge: Number(document.charges.surcharge),
          fumigation: Number(document.charges.fumigation),
          documentCharges: Number(document.charges.documentCharges),
          discount: Number(document.charges.discount),
        },
        chargesTotal: Number(document.chargesTotal),
        grandTotal: Number(document.grandTotal),
        pos: sourceOrders,
        items: document.items.map((line) => ({
          rowNum: line.row,
          poNumber: line.poNumber,
          containerNumber: request.containerNumber,
          supplierCode: document.supplierCode,
          barcode: line.barcode,
          stockItemId: null,
          itemName: line.itemName,
          quantity: Number(line.quantity),
          rate: Number(line.rate),
          lineTotal: Number(line.lineTotal),
          currency: "USD",
          currencyExplicit: true,
          freight: 0,
          surcharge: 0,
          fumigation: 0,
          discount: 0,
          documentCharges: 0,
        })),
      },
    ],
  };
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

async function authorizeLinkedImportTx(
  database: DbTransaction,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest
): Promise<boolean> {
  if (!actor?.employeeId || sourceCompanyId === request.destinationCompanyId) return false;
  const memberships = await activeMemberships(database, actor, [sourceCompanyId, request.destinationCompanyId]);
  if (
    !memberships.some((row) => row.companyId === sourceCompanyId) ||
    !memberships.some((row) => row.companyId === request.destinationCompanyId)
  )
    return false;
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

async function authorizeLinkedImport(
  context: unknown,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest
): Promise<boolean> {
  return authorizeLinkedImportTx(tx(context), actor, sourceCompanyId, request);
}

async function runtimePlan(
  database: DbTransaction,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest,
  document: PurchaseDocument,
  fileSha256: string
): Promise<RuntimePlan | null> {
  if (!(await authorizeLinkedImportTx(database, actor, sourceCompanyId, request))) return null;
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

async function planLinkedPurchaseTx(
  database: DbTransaction,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest,
  document: PurchaseDocument,
  fileSha256: string
): Promise<ReadyLinkedPurchasePlan | BlockedPurchasePlan> {
  const runtime = await runtimePlan(database, actor, sourceCompanyId, request, document, fileSha256);
  if (!runtime) return blocked(0, "unsupported_workflow");
  const landed = document.grandTotal;
  const mappings = runtime.mappings.map((row) => ({
    row: row.rowNum,
    sourceStockItemId: row.sourceItemId,
    destinationStockItemId: requirePresent(row.destinationItemId),
    match: "supplier_mapping" as const,
  }));
  const journal: ReadyLinkedPurchasePlan["journal"] = [
    {
      companyId: sourceCompanyId,
      voucherKey: "source-purchase",
      targetType: "account",
      targetId: runtime.accounts.ar,
      side: "debit",
      amount: landed,
    },
    ...runtime.importPlans[0].sourcePos.map((order) => ({
      companyId: sourceCompanyId,
      voucherKey: "source-purchase",
      targetType: "supplier" as const,
      targetId: runtime.external.id,
      side: "credit" as const,
      amount: order.supplierCredit,
    })),
    {
      companyId: request.destinationCompanyId,
      voucherKey: "destination-otw",
      targetType: "account",
      targetId: runtime.accounts.git,
      side: "debit",
      amount: landed,
    },
    {
      companyId: request.destinationCompanyId,
      voucherKey: "destination-otw",
      targetType: "supplier",
      targetId: runtime.destinationSupplier.id,
      side: "credit",
      amount: landed,
    },
  ];
  const basis = {
    sourceCompanyId,
    request,
    fileSha256,
    relationshipId: runtime.policy.id,
    relationshipVersion: runtime.policy.version,
    accounts: runtime.accounts,
    mappings,
    sourceOrderNumbers: runtime.importPlans[0].sourcePos.map((order) => order.originalPoNumber),
    destinationSupplierId: runtime.destinationSupplier.id,
    destinationOrder: { itemsTotal: document.itemsTotal, charges: document.charges, grandTotal: document.grandTotal },
    journal,
  };
  return {
    status: "ready",
    externalSupplierCode: runtime.external.code,
    relationshipId: runtime.policy.id,
    relationshipVersion: runtime.policy.version,
    destinationCompanyId: request.destinationCompanyId,
    destinationSupplierId: runtime.destinationSupplier.id,
    mappings,
    sourceOrderNumbers: basis.sourceOrderNumbers,
    destinationOrder: basis.destinationOrder,
    journal,
    effectRevision: stableRevision(basis),
  };
}

async function planLinkedPurchase(
  context: unknown,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest,
  document: PurchaseDocument,
  fileSha256: string
): Promise<ReadyLinkedPurchasePlan | BlockedPurchasePlan> {
  return planLinkedPurchaseTx(tx(context), actor, sourceCompanyId, request, document, fileSha256);
}

async function postLinkedAtomically(
  context: unknown,
  actor: ConnectorActor,
  sourceCompanyId: number,
  plan: LinkedPurchasePlan,
  _idempotencyKey: string
): Promise<{ receiptId: string }> {
  const database = tx(context);
  await database.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK}, ${sourceCompanyId})`);
  const fresh = await planLinkedPurchaseTx(
    database,
    actor,
    sourceCompanyId,
    plan.request,
    plan.document,
    plan.fileSha256
  );
  if (fresh.status !== "ready" || fresh.effectRevision !== plan.canonicalPlan.effectRevision)
    throw new Error("HMD linked purchase plan changed");
  const runtime = await runtimePlan(database, actor, sourceCompanyId, plan.request, plan.document, plan.fileSha256);
  if (!runtime || runtime.policy.id !== fresh.relationshipId || runtime.policy.version !== fresh.relationshipVersion)
    throw new Error("HMD linked relationship changed");
  const ctx: IntercompanyImportTxContext = {
    sourceCompanyId,
    userId: actor.employeeId,
    username: actor.employeeId,
    preview: runtime.preview,
    input: runtime.input,
    ids: [runtime.policy.id],
    destinations: [runtime.destination.id],
    plans: runtime.importPlans,
    policies: [runtime.policy],
    requireExistingStockMappings: true,
  };
  const result = await postIntercompanyImportTx(database, ctx);
  if (
    !result.success ||
    result.containerCount !== 1 ||
    result.createdDestinationStockItems !== 0 ||
    result.reusedDestinationStockLines !== plan.document.items.length ||
    result.totalIntercompanyCost !== plan.document.grandTotal ||
    result.containers.length !== 1
  )
    throw new Error("HMD linked purchase canonical result mismatch");
  const posted = result.containers[0];
  const [readback] = await database
    .select({
      containerId: containers.id,
      status: containers.status,
      offloadDate: containers.offloadDate,
      tradeId: intercompanyTrades.id,
      destinationPoId: intercompanyTrades.destinationPoId,
    })
    .from(containers)
    .innerJoin(intercompanyTrades, eq(intercompanyTrades.physicalContainerId, containers.id))
    .where(
      and(
        eq(containers.id, posted.containerId),
        eq(containers.companyId, sourceCompanyId),
        eq(intercompanyTrades.id, posted.tradeId)
      )
    )
    .limit(1);
  if (
    !readback ||
    readback.status !== "OTW" ||
    readback.offloadDate ||
    readback.destinationPoId !== posted.destinationPoId
  )
    throw new Error("HMD linked purchase readback failed");
  const destinationLines = await database
    .select({ id: poLineItems.id })
    .from(poLineItems)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLineItems.poId))
    .where(
      and(
        eq(purchaseOrders.id, posted.destinationPoId),
        eq(purchaseOrders.companyId, plan.request.destinationCompanyId)
      )
    );
  if (destinationLines.length !== plan.document.items.length)
    throw new Error("HMD linked destination lines incomplete");
  return { receiptId: `linked-purchase-${result.batchId}` };
}

export function createHmdLinkedPurchaseServices(input: { erpCommit: string }): LinkedPurchasingServices<unknown> {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return Object.freeze({ authorizeLinkedImport, planLinkedPurchase, postLinkedAtomically });
}
