import { and, inArray, or, sql } from "drizzle-orm";
import { purchaseOrders } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { boundedEvidence, MAX_EVIDENCE_ROWS } from "../payment-core/cutoverAuditCore";
import { getInventoryCutover } from "../../accounting/perpetualInventory/cutover";
import { collectCreditAccounts, collectIntercompanySetup, collectStockIdentity } from "./collectCutoverCompanySetup";
import {
  collectContainerCharges,
  collectContainerFreight,
  collectContainerMovements,
  collectContainersAndLines,
  cutoverDocumentScope,
} from "./collectCutoverContainers";
import { collectLinkedTrades } from "./collectCutoverTrades";
import { collectParentMarkers, collectVoucherEvidence } from "./collectCutoverVouchers";

const limit = MAX_EVIDENCE_ROWS + 1;

async function collectSupplierMasters(tx: DbTransaction, relatedCompanyIds: number[]) {
  return boundedEvidence(
    await tx
      .select({
        id: companyScopedSuppliers.id,
        companyId: companyScopedSuppliers.companyId,
        code: companyScopedSuppliers.code,
        name: companyScopedSuppliers.legalName,
        taxId: companyScopedSuppliers.taxId,
        active: companyScopedSuppliers.active,
        deleted: sql<boolean>`${companyScopedSuppliers.deletedAt} IS NOT NULL`,
        openingAmount: companyScopedSuppliers.openingBalance,
        openingSide: sql<string | null>`${companyScopedSuppliers}."opening_balance_side"`,
        openingNativeAmount: sql<string | null>`to_jsonb(${companyScopedSuppliers})->>'opening_balance_native_amount'`,
        openingHistoricalRate: sql<
          string | null
        >`to_jsonb(${companyScopedSuppliers})->>'opening_balance_historical_rate'`,
        openingBaseAmount: sql<string | null>`to_jsonb(${companyScopedSuppliers})->>'opening_balance_base_amount'`,
        openingCurrency: sql<string | null>`to_jsonb(${companyScopedSuppliers})->>'opening_balance_currency'`,
        createdAt: companyScopedSuppliers.createdAt,
        masterEvidence: sql<unknown>`to_jsonb(${companyScopedSuppliers})`,
      })
      .from(companyScopedSuppliers)
      .where(inArray(companyScopedSuppliers.companyId, relatedCompanyIds))
      .orderBy(companyScopedSuppliers.id)
      .limit(limit),
    "supplier masters"
  );
}

/** The transaction and all company IDs are established by the authenticated audit entry point. */
export async function collectCutoverDocuments(
  tx: DbTransaction,
  input: { erpCompanyId: number; propertiesCompanyId: number; allCompanyIds: number[]; relatedCompanyIds: number[] }
) {
  const { erpCompanyId, propertiesCompanyId, allCompanyIds, relatedCompanyIds } = input;
  const pair = [erpCompanyId, propertiesCompanyId];
  const supplierMasters = await collectSupplierMasters(tx, relatedCompanyIds);
  const supplierIds = supplierMasters.filter((s) => pair.includes(s.companyId)).map((s) => s.id);
  if (supplierIds.length > 4000)
    throw new Error("Supplier audit requires partitioned evidence; no partial manifest returned");
  const supplierRefs = supplierIds.length ? inArray(purchaseOrders.supplierId, supplierIds) : sql`false`;
  // Include former children and all POs referencing either supplier master, even offloaded and sold.
  const pos = boundedEvidence(
    await tx
      .select()
      .from(purchaseOrders)
      .where(
        and(
          inArray(purchaseOrders.companyId, allCompanyIds),
          or(inArray(purchaseOrders.companyId, relatedCompanyIds), supplierRefs)
        )
      )
      .orderBy(purchaseOrders.id)
      .limit(limit),
    "purchase orders"
  );
  const scope = cutoverDocumentScope(tx, { allCompanyIds, relatedCompanyIds }, supplierRefs);
  const containerEvidence = await collectContainersAndLines(tx, scope);
  const { stockCatalog, stockGroupCatalog, stockCategoryCatalog, stockAliases } = await collectStockIdentity(
    tx,
    relatedCompanyIds
  );
  const chargeEvidence = await collectContainerCharges(tx, scope);
  const freightEvidence = await collectContainerFreight(tx, scope);
  const movementEvidence = await collectContainerMovements(tx, scope);
  const tradeEvidence = await collectLinkedTrades(tx, scope);

  const setup = await collectIntercompanySetup(tx, allCompanyIds, relatedCompanyIds);
  const { settings, globalParent, links, posConfigs, transfers, policies, ledgerMasters } = setup;
  const { relevantMarkers, parentVoucherIds } = await collectParentMarkers(tx, allCompanyIds, pos);
  const creditAccountIds = collectCreditAccounts(setup);
  if (creditAccountIds.size > 10000) throw new Error("Credit account audit requires partitioned evidence");
  const ids = [...creditAccountIds].sort((a, b) => a - b);
  const voucherEvidence = await collectVoucherEvidence(tx, scope, {
    erpCompanyId,
    supplierIds,
    creditAccountIds: ids,
    parentVoucherIds,
  });
  // Capture explicit presence/absence for every authorized company; an absent
  // per-PO GIT journal alone does not establish the accounting basis.
  const inventoryCutovers = [];
  for (const companyId of allCompanyIds) {
    inventoryCutovers.push({ companyId, cutover: await getInventoryCutover(tx, companyId) });
  }
  return {
    inventoryCutovers,
    supplierMasters,
    pos,
    ...containerEvidence,
    stockCatalog,
    stockAliases,
    stockGroups: stockGroupCatalog,
    stockCategories: stockCategoryCatalog,
    ...chargeEvidence,
    ...freightEvidence,
    ...movementEvidence,
    ...tradeEvidence,
    settings,
    globalParentValue: globalParent?.value ?? null,
    links,
    posConfigs,
    transfers,
    policies,
    ledgerMasters,
    creditAccountIds: ids,
    parentMarkers: relevantMarkers,
    ...voucherEvidence,
  };
}
