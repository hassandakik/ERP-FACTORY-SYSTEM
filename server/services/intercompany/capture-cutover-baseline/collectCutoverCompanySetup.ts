import { eq, inArray, or } from "drizzle-orm";
import {
  companySettings,
  intercompanyAccountLinks,
  interCompanyTransfers,
  intercompanyPosConfigs,
  intercompanyRelationshipPolicies,
  ledgerAccounts,
  stockItems,
  stockGroups,
  stockCategories,
  stockItemCodeAliases,
  systemSettings,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { boundedEvidence, MAX_EVIDENCE_ROWS } from "../payment-core/cutoverAuditCore";

const limit = MAX_EVIDENCE_ROWS + 1;

export async function collectStockIdentity(tx: DbTransaction, relatedCompanyIds: number[]) {
  const stockCatalog = boundedEvidence(
    await tx
      .select({
        id: stockItems.id,
        companyId: stockItems.companyId,
        code: stockItems.code,
        name: stockItems.name,
        uom: stockItems.uom,
        active: stockItems.active,
        deletedAt: stockItems.deletedAt,
        stockGroupId: stockItems.stockGroupId,
        categoryId: stockItems.categoryId,
      })
      .from(stockItems)
      .where(inArray(stockItems.companyId, relatedCompanyIds))
      .orderBy(stockItems.id)
      .limit(limit),
    "stock identity catalog"
  );
  const stockGroupCatalog = boundedEvidence(
    await tx
      .select({
        id: stockGroups.id,
        companyId: stockGroups.companyId,
        code: stockGroups.code,
        name: stockGroups.name,
        active: stockGroups.active,
        deletedAt: stockGroups.deletedAt,
      })
      .from(stockGroups)
      .where(inArray(stockGroups.companyId, relatedCompanyIds))
      .orderBy(stockGroups.id)
      .limit(limit),
    "stock identity groups"
  );
  const stockCategoryCatalog = boundedEvidence(
    await tx
      .select({
        id: stockCategories.id,
        companyId: stockCategories.companyId,
        name: stockCategories.name,
        active: stockCategories.active,
      })
      .from(stockCategories)
      .where(inArray(stockCategories.companyId, relatedCompanyIds))
      .orderBy(stockCategories.id)
      .limit(limit),
    "stock identity categories"
  );
  const stockAliases = boundedEvidence(
    await tx
      .select({
        id: stockItemCodeAliases.id,
        companyId: stockItemCodeAliases.companyId,
        stockItemId: stockItemCodeAliases.stockItemId,
        aliasCode: stockItemCodeAliases.aliasCode,
      })
      .from(stockItemCodeAliases)
      .where(inArray(stockItemCodeAliases.companyId, relatedCompanyIds))
      .orderBy(stockItemCodeAliases.id)
      .limit(limit),
    "stock identity aliases"
  );
  return { stockCatalog, stockGroupCatalog, stockCategoryCatalog, stockAliases };
}

async function collectLedgerMasters(tx: DbTransaction, relatedCompanyIds: number[]) {
  return boundedEvidence(
    await tx
      .select({
        id: ledgerAccounts.id,
        companyId: ledgerAccounts.companyId,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        accountType: ledgerAccounts.accountType,
        openingBalance: ledgerAccounts.openingBalance,
        openingBalanceSide: ledgerAccounts.openingBalanceSide,
        deletedAt: ledgerAccounts.deletedAt,
        active: ledgerAccounts.active,
        openingCurrency: ledgerAccounts.openingBalanceCurrency,
        openingNativeAmount: ledgerAccounts.openingBalanceNativeAmount,
        openingHistoricalRate: ledgerAccounts.openingBalanceHistoricalRate,
        openingBaseAmount: ledgerAccounts.openingBalanceBaseAmount,
      })
      .from(ledgerAccounts)
      .where(inArray(ledgerAccounts.companyId, relatedCompanyIds))
      .orderBy(ledgerAccounts.id)
      .limit(limit),
    "ledger accounts"
  );
}

/** Account setup that can tie the pair together: settings, links, POS configs, transfers, policies and ledgers. */
export async function collectIntercompanySetup(
  tx: DbTransaction,
  allCompanyIds: number[],
  relatedCompanyIds: number[]
) {
  const settings = await tx
    .select({
      companyId: companySettings.companyId,
      parentCreditAccountId: companySettings.parentCreditAccountId,
      netPositionAdjustment: companySettings.netPositionAdjustment,
    })
    .from(companySettings)
    .where(inArray(companySettings.companyId, allCompanyIds))
    .orderBy(companySettings.companyId);
  const [globalParent] = await tx
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, "parentCompanyId"));
  const links = boundedEvidence(
    await tx
      .select()
      .from(intercompanyAccountLinks)
      .where(
        or(
          inArray(intercompanyAccountLinks.sourceCompanyId, relatedCompanyIds),
          inArray(intercompanyAccountLinks.destCompanyId, relatedCompanyIds)
        )
      )
      .orderBy(intercompanyAccountLinks.id)
      .limit(limit),
    "intercompany links"
  );
  const posConfigs = await tx
    .select()
    .from(intercompanyPosConfigs)
    .where(
      or(
        inArray(intercompanyPosConfigs.sourceCompanyId, relatedCompanyIds),
        inArray(intercompanyPosConfigs.destCompanyId, relatedCompanyIds)
      )
    )
    .orderBy(intercompanyPosConfigs.id);
  const transfers = boundedEvidence(
    await tx
      .select()
      .from(interCompanyTransfers)
      .where(
        or(
          inArray(interCompanyTransfers.fromCompanyId, relatedCompanyIds),
          inArray(interCompanyTransfers.toCompanyId, relatedCompanyIds)
        )
      )
      .orderBy(interCompanyTransfers.id)
      .limit(limit),
    "intercompany transfers"
  );
  const policies = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(
      or(
        inArray(intercompanyRelationshipPolicies.sourceCompanyId, relatedCompanyIds),
        inArray(intercompanyRelationshipPolicies.destinationCompanyId, relatedCompanyIds)
      )
    )
    .orderBy(intercompanyRelationshipPolicies.id);
  const ledgerMasters = await collectLedgerMasters(tx, relatedCompanyIds);
  return { settings, globalParent, links, posConfigs, transfers, policies, ledgerMasters };
}

/** Every ledger account the setup names, plus accounts whose name suggests an intercompany balance. */
export function collectCreditAccounts(setup: Awaited<ReturnType<typeof collectIntercompanySetup>>) {
  const { settings, links, posConfigs, transfers, policies, ledgerMasters } = setup;
  const creditAccountIds = new Set<number>([
    ...links.flatMap((l) => [l.sourceLedgerAccountId, l.destLedgerAccountId]),
    ...posConfigs.flatMap((l) => [l.sourceIntercoAccountId, l.destIntercoAccountId]),
    ...transfers.flatMap((l) => [l.fromLedgerAccountId, l.toLedgerAccountId]),
  ]);
  for (const s of settings) if (s.parentCreditAccountId !== null) creditAccountIds.add(s.parentCreditAccountId);
  for (const l of ledgerMasters) {
    // Name is discovery evidence only; never identifies a verified account mapping.
    if (/intercompany|credit/i.test(l.accountType + " " + l.name)) creditAccountIds.add(l.id);
  }
  for (const p of policies)
    for (const id of [p.sourceReceivableAccountId, p.destinationPayableAccountId]) if (id) creditAccountIds.add(id);
  return creditAccountIds;
}
