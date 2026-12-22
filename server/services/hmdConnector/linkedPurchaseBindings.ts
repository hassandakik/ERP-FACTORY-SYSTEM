import { parentSettlement } from "./parentSettlement";
import { type PurchaseSource, type RuntimePlan, runtimePlan, authorizeLinkedImportTx } from "./linkedPurchaseRuntime";

import { requirePresent } from "../../lib/requirePresent";
import { linkedRevision } from "./effectRevision";
import { and, eq, sql } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import { containers, intercompanyTrades, poLineItems, purchaseOrders } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { IMPORT_LOCK, type IntercompanyImportTxContext } from "../intercompany/getTradingSetup";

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

function tx(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return connectorTransaction(context as PoolClient);
}

function blocked(row: number, code: string): BlockedPurchasePlan {
  return { status: "blocked", issues: [{ row, code: code as BlockedPurchasePlan["issues"][number]["code"] }] };
}

async function authorizeLinkedImport(
  context: unknown,
  actor: ConnectorActor,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest
): Promise<boolean> {
  return authorizeLinkedImportTx(tx(context), actor, sourceCompanyId, request);
}

async function planLinkedPurchaseTx(
  context: unknown,
  actor: ConnectorActor,
  sourceCompanyId: number,
  { request, document, fileSha256 }: PurchaseSource
): Promise<ReadyLinkedPurchasePlan | BlockedPurchasePlan> {
  const database = tx(context);
  const runtime = await runtimePlan(database, actor, sourceCompanyId, { request, document, fileSha256 });
  if (!runtime) return blocked(0, "unsupported_workflow");
  const landed = document.grandTotal;
  const mappings = runtime.mappings.map((row) => ({
    row: row.rowNum,
    sourceStockItemId: row.sourceItemId,
    destinationStockItemId: requirePresent(row.destinationItemId),
    match: "supplier_mapping" as const,
  }));
  const settlement = await parentSettlement(context, database, actor, sourceCompanyId, {
    input: request,
    doc: document,
  });
  const journal = [...linkedJournal(runtime, sourceCompanyId, request, landed), ...(settlement?.lines ?? [])];
  const basis = {
    settlement: settlement?.revision ?? null,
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
    effectRevision: linkedRevision("purchase", basis),
  };
}

async function planLinkedPurchase(
  ...args: Parameters<LinkedPurchasingServices<unknown>["planLinkedPurchase"]>
): Promise<ReadyLinkedPurchasePlan | BlockedPurchasePlan> {
  const [context, actor, sourceCompanyId, request, document, fileSha256] = args;
  return planLinkedPurchaseTx(context, actor, sourceCompanyId, { request, document, fileSha256 });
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
  const fresh = await planLinkedPurchaseTx(context, actor, sourceCompanyId, plan);
  if (fresh.status !== "ready" || fresh.effectRevision !== plan.canonicalPlan.effectRevision)
    throw new Error("HMD linked purchase plan changed");
  const runtime = await runtimePlan(database, actor, sourceCompanyId, plan);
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
  const settlement = await parentSettlement(context, database, actor, sourceCompanyId, {
    input: plan.request,
    doc: plan.document,
  });
  const result = await postIntercompanyImportTx(database, ctx);
  const posted = postedContainer(result, plan);
  await verifyPurchase(database, sourceCompanyId, posted, plan);
  await settlement?.post();
  return { receiptId: `linked-purchase-${result.batchId}` };
}

export function createHmdLinkedPurchaseServices(input: { erpCommit: string }): LinkedPurchasingServices<unknown> {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return Object.freeze({ authorizeLinkedImport, planLinkedPurchase, postLinkedAtomically });
}

function linkedJournal(
  runtime: RuntimePlan,
  sourceCompanyId: number,
  request: LinkedPurchaseRequest,
  landed: PurchaseDocument["grandTotal"]
) {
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
  return journal;
}

function postedContainer(result: Awaited<ReturnType<typeof postIntercompanyImportTx>>, plan: LinkedPurchasePlan) {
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
  return posted;
}

async function verifyPurchase(
  database: DbTransaction,
  sourceCompanyId: number,
  posted: ReturnType<typeof postedContainer>,
  plan: LinkedPurchasePlan
) {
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
}
