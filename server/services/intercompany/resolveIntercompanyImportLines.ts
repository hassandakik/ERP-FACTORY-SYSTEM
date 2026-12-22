// Extracted from ./getTradingSetup.ts
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  companies,
  containers,
  importLogs,
  intercompanyImportBatches,
  intercompanyRelationshipPolicies,
  ledgerAccounts,
  purchaseOrders,
  stockItemCodeAliases,
  stockItems,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { type DbTransaction } from "../../db";
import { planDestinationStockMapping } from "./destinationStockMapping";
import { kinshasaEurogulfStockGroupId } from "./payment-core/kinshasaEurogulfCatalog";
import { loadKinshasaHistoricalStockProofs } from "./payment-core/kinshasaHistoricalStockProof";
import { logAudit } from "../../routes/helpers/_helpers";
import { assert, TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import { defined } from "@shared/defined";
import {
  type Policy,
  type IntercompanyImportTxContext,
  verifiesDestinationPartner,
  assertPoliciesUnchanged,
  assertSheetSupplierCodes,
} from "./hasPreviouslyPostedPartnerLink";
export { type Policy, type IntercompanyImportTxContext } from "./hasPreviouslyPostedPartnerLink";

export const IMPORT_LOCK = 741235;

/** The columns of a ledger account that the policy check reads. */
type Account = Pick<typeof ledgerAccounts.$inferSelect, "id" | "companyId" | "accountType" | "deletedAt">;

function verifyAccount(all: Account[], companyId: number, id: number | null, kind: RegExp, purpose: string): number {
  const match = all.find((a) => a.id === id && a.companyId === companyId && !a.deletedAt);
  assert(match && kind.test(match.accountType), purpose + " must be a correctly typed account in company " + companyId);
  return match.id;
}

export function validatedAccounts(p: Policy, all: Account[]) {
  return {
    ar: verifyAccount(all, p.sourceCompanyId, p.sourceReceivableAccountId, /asset/i, "Receivable"),
    ap: verifyAccount(all, p.destinationCompanyId, p.destinationPayableAccountId, /liability/i, "Payable"),
    sales: verifyAccount(all, p.sourceCompanyId, p.sourceSalesAccountId, /income|sales|revenue/i, "Sales"),
    purchase: verifyAccount(all, p.sourceCompanyId, p.sourcePurchaseAccountId, /expense|cost/i, "Purchases"),
    cogs: verifyAccount(all, p.sourceCompanyId, p.sourceCostAccountId, /expense|cost/i, "COGS"),
    charges: verifyAccount(all, p.sourceCompanyId, p.sourceChargeAccrualAccountId, /liability/i, "Charge accrual"),
    git: verifyAccount(all, p.destinationCompanyId, p.destinationGitAccountId, /asset/i, "Goods in transit"),
  };
}

export function assertUsdPair(a: { baseCurrency: string | null }, b: { baseCurrency: string | null }) {
  assert(
    (a.baseCurrency || "USD").toUpperCase() === "USD" && (b.baseCurrency || "USD").toUpperCase() === "USD",
    "Phase 2 only supports USD-base companies; historical FX is planned for Phase 4"
  );
}

export async function resolveIntercompanyImportLines(tx: DbTransaction, ctx: IntercompanyImportTxContext) {
  const { sourceCompanyId, userId, preview, input, plans, policies } = ctx;
  await lockImport(tx, ctx);
  const { source, external, mappedAccounts } = await importParties(tx, ctx);
  const state = await importStockPlan(tx, ctx, external);
  const { priorPos, previewStock, stockInput } = state;
  await createSourceItems(tx, ctx, state);
  const plannedStock = previewStock.sourceCreations.length ? planDestinationStockMapping(stockInput) : previewStock;
  assert(!plannedStock.sourceCreations.length, "Properties stock identity was not materialized");
  const createdStockItemIds = await createDestinationItems(tx, ctx, plannedStock);
  return {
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
  };
}

async function lockImport(tx: DbTransaction, ctx: IntercompanyImportTxContext) {
  const { sourceCompanyId, policies, preview, plans, ids } = ctx;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK}, ${sourceCompanyId})`);
  // Partner settings may have changed while the request awaited the source lock.
  // Never post under a stale account map or a now-disabled relationship.
  const freshPolicies = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(inArray(intercompanyRelationshipPolicies.id, ids))
    .for("update");
  assertPoliciesUnchanged(policies, freshPolicies, sourceCompanyId);
  const [existing] = await tx
    .select({ id: intercompanyImportBatches.id })
    .from(intercompanyImportBatches)
    .where(
      and(
        eq(intercompanyImportBatches.sourceCompanyId, sourceCompanyId),
        eq(intercompanyImportBatches.fileSha256, preview.sha256)
      )
    )
    .limit(1);
  const [legacy] = await tx
    .select({ id: importLogs.id })
    .from(importLogs)
    .where(eq(importLogs.fileHash, preview.md5))
    .limit(1);
  if (existing || legacy) throw new TradingImportError(409, "This Excel file has already been imported");
  const collisions = await tx
    .select({ containerNumber: containers.containerNumber })
    .from(containers)
    .where(
      inArray(
        sql`UPPER(BTRIM(${containers.containerNumber}))`,
        plans.map((p) => p.containerNumber.trim().toUpperCase())
      )
    )
    .limit(1);
  if (collisions.length)
    throw new TradingImportError(409, "Container already exists: " + collisions[0].containerNumber);
}

async function importParties(tx: DbTransaction, ctx: IntercompanyImportTxContext) {
  const { sourceCompanyId, destinations, input, preview, policies } = ctx;
  const [source] = await tx.select().from(companies).where(eq(companies.id, sourceCompanyId));
  const otherCompanies = await tx.select().from(companies).where(inArray(companies.id, destinations));
  const resolveSourceCompanyPropertiesActive = () => source?.companyType === "properties" && source.active && otherCompanies.length === destinations.length;
  assert(
    resolveSourceCompanyPropertiesActive(),
    "Configured companies are not active"
  );
  for (const dest of otherCompanies) assertUsdPair(source, dest);
  const [external] = await tx
    .select()
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.id, input.externalSupplierId),
        eq(companyScopedSuppliers.companyId, sourceCompanyId),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    );
  assert(external, "External supplier must belong to the Properties company");
  assertSheetSupplierCodes(preview, external);
  const accounts = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(inArray(ledgerAccounts.companyId, [sourceCompanyId, ...destinations]), isNull(ledgerAccounts.deletedAt))
    );
  const mappedAccounts = new Map(policies.map((p) => [p.id, validatedAccounts(p, accounts)]));
  for (const policyAccounts of mappedAccounts.values()) {
    assert(policyAccounts.purchase !== policyAccounts.cogs, "Purchases and COGS accounts must be distinct");
  }
  const partners = await tx
    .select()
    .from(companyScopedSuppliers)
    .where(
      inArray(
        companyScopedSuppliers.id,
        policies.flatMap((p) => (p.destinationSupplierId ? [p.destinationSupplierId] : []))
      )
    );
  for (const p of policies) {
    const partner = partners.find(
      (s) => s.id === p.destinationSupplierId && s.companyId === p.destinationCompanyId && s.active && !s.deletedAt
    );
    assert(
      partner && (await verifiesDestinationPartner(tx, p, partner, source.name)),
      "Destination supplier must be the source Properties company"
    );
  }

  return { source, external, mappedAccounts };
}

async function importStockPlan(
  tx: DbTransaction,
  ctx: IntercompanyImportTxContext,
  external: Awaited<ReturnType<typeof importParties>>["external"]
) {
  const { sourceCompanyId, destinations, plans, policies } = ctx;
  const scopeIds = [sourceCompanyId, ...destinations];
  const [stock, aliases, priorPos] = await Promise.all([
    tx.select().from(stockItems).where(inArray(stockItems.companyId, scopeIds)),
    tx.select().from(stockItemCodeAliases).where(inArray(stockItemCodeAliases.companyId, scopeIds)),
    tx
      .select({
        companyId: purchaseOrders.companyId,
        poNumber: purchaseOrders.poNumber,
      })
      .from(purchaseOrders)
      .where(inArray(purchaseOrders.companyId, scopeIds)),
  ]);
  // PHASE 4 — Resolve every source line against verified Properties stock,
  // then check destination code/aliases/name and UOM. A missing destination
  // item is safe to create only when every batch row has passed this
  // read-only plan. Conflicting or ambiguous identities reject the batch.
  const verifiedGroupId = await kinshasaEurogulfStockGroupId(tx, sourceCompanyId, destinations, external);
  const catalogInput = {
    sourceCompanyId,
    items: stock,
    aliases,
    allowedDestinationIds: destinations,
    kinshasaEurogulfStockGroupId: verifiedGroupId,
    lines: plans.flatMap((plan) => {
      const policy = defined(
        policies.find((p) => p.id === plan.relationshipId),
        `trading relationship ${plan.relationshipId}`
      );
      return plan.lines.map((line) => ({
        containerNumber: plan.containerNumber,
        destinationCompanyId: policy.destinationCompanyId,
        rowNum: line.rowNum,
        barcode: line.barcode,
        itemName: line.itemName,
      }));
    }),
  };
  const historicalStockProofs = await loadKinshasaHistoricalStockProofs(tx, verifiedGroupId, catalogInput);
  const stockInput = { ...catalogInput, historicalStockProofs };
  const previewStock = planDestinationStockMapping(stockInput);
  if (ctx.requireExistingStockMappings) {
    assert(
      previewStock.sourceCreations.length === 0 && previewStock.creations.length === 0,
      "This import requires existing source and destination stock mappings"
    );
  }
  return { stock, aliases, priorPos, previewStock, stockInput };
}

async function createSourceItems(
  tx: DbTransaction,
  ctx: IntercompanyImportTxContext,
  state: Awaited<ReturnType<typeof importStockPlan>>
) {
  const { sourceCompanyId, userId, username } = ctx;
  const { previewStock, stock, aliases } = state;
  for (const seed of previewStock.sourceCreations) {
    const [item] = await tx
      .insert(stockItems)
      .values({
        companyId: sourceCompanyId,
        code: seed.code,
        name: seed.name,
        uom: seed.uom,
        active: true,
        openingQty: "0",
        openingRate: "0",
        openingValue: "0",
        sellingPrice: "0",
      })
      .returning();
    assert(item && item.companyId === sourceCompanyId, "Properties stock item creation failed");
    stock.push(item);
    for (const aliasCode of seed.aliases) {
      const [alias] = await tx
        .insert(stockItemCodeAliases)
        .values({
          companyId: sourceCompanyId,
          stockItemId: item.id,
          aliasCode,
        })
        .returning();
      assert(alias, "Properties stock alias creation failed");
      aliases.push(alias);
    }
    await logAudit(
      {
        userId,
        username,
        companyId: sourceCompanyId,
        action: "create",
        tableName: "stock_items",
        recordId: item.id,
        recordIdentifier: item.code,
        changes: {
          code: { old: null, new: item.code },
          openingQty: { old: null, new: "0" },
          openingValue: { old: null, new: "0" },
          verifiedKinshasaItemId: { old: null, new: seed.destinationItemId },
        },
      },
      tx
    );
  }
}

async function createDestinationItems(
  tx: DbTransaction,
  ctx: IntercompanyImportTxContext,
  plannedStock: ReturnType<typeof planDestinationStockMapping>
) {
  const { userId, username } = ctx;

  // The source-level advisory lock already serializes intercompany imports.
  // All newly-created items, the paired POs, GIT journals and audit records
  // are committed or rolled back together in this single transaction.
  const createdStockItemIds = new Map<string, number>();
  for (const missing of plannedStock.creations) {
    const [created] = await tx
      .insert(stockItems)
      .values({
        companyId: missing.companyId,
        code: missing.code,
        name: missing.name,
        uom: missing.uom,
        openingQty: "0",
        openingRate: "0",
        openingValue: "0",
        sellingPrice: "0",
        active: true,
      })
      .returning();
    assert(created && created.companyId === missing.companyId, "Destination stock item creation failed");
    createdStockItemIds.set(missing.key, created.id);
    await logAudit(
      {
        userId,
        username,
        companyId: created.companyId,
        action: "create",
        tableName: "stock_items",
        recordId: created.id,
        recordIdentifier: created.code,
        changes: {
          code: { old: null, new: created.code },
          name: { old: null, new: created.name },
          uom: { old: null, new: created.uom },
          openingQty: { old: null, new: "0" },
          openingValue: { old: null, new: "0" },
          sourcePropertiesItemId: { old: null, new: missing.sourceItemId },
        },
      },
      tx
    );
  }
  return createdStockItemIds;
}
