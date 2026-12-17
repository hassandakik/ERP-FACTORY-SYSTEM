import { and, eq, sql } from "drizzle-orm";
import { ledgerAccounts, maliDepotContractDrafts, propertyContracts, propertyUnits } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { writeAuditEvent } from "../audit";
import { assertDepotOwner, type DepotActor } from "./depotHistoricalRentReview";
import { refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

type DraftInput = {
  unitId: number;
  tenantName: string;
  prepaidAccountId: number;
  expenseAccountId: number;
};

const draftFields = {
  unitId: maliDepotContractDrafts.unitId,
  tenantName: maliDepotContractDrafts.tenantName,
  prepaidAccountId: maliDepotContractDrafts.prepaidAccountId,
  expenseAccountId: maliDepotContractDrafts.expenseAccountId,
  startDate: maliDepotContractDrafts.startDate,
  rentalAmount: maliDepotContractDrafts.rentalAmount,
  openingAmount: maliDepotContractDrafts.openingAmount,
  currency: maliDepotContractDrafts.currency,
  billingPolicy: maliDepotContractDrafts.billingPolicy,
  status: maliDepotContractDrafts.status,
};

async function readDraft(tx: DbTransaction, companyId: number) {
  const [draft] = await tx
    .select(draftFields)
    .from(maliDepotContractDrafts)
    .where(eq(maliDepotContractDrafts.companyId, companyId));
  return draft ?? null;
}

export function readMaliDepotContractDraft(companyId: number, actor: DepotActor) {
  return db.transaction(async (tx) => {
    await assertDepotOwner(tx, companyId, actor);
    return readDraft(tx, companyId);
  });
}

async function verifyVacantDepot(tx: DbTransaction, companyId: number, unitId: number) {
  const [unit] = await tx
    .select()
    .from(propertyUnits)
    .where(and(eq(propertyUnits.companyId, companyId), eq(propertyUnits.id, unitId)))
    .for("update");
  if (
    !unit?.active ||
    unit.module !== "ERP" ||
    unit.unitType !== "SHOP" ||
    unit.unitNumber.trim().toUpperCase() !== "MALI DEPOT 1"
  )
    return refuse("MALI_DEPOT_DRAFT_UNIT_INVALID");
  const live = await tx
    .select({ id: propertyContracts.id })
    .from(propertyContracts)
    .where(
      and(
        eq(propertyContracts.companyId, companyId),
        eq(propertyContracts.unitId, unitId),
        eq(propertyContracts.module, "ERP"),
        eq(propertyContracts.status, "ACTIVE")
      )
    )
    .limit(1);
  if (live.length) return refuse("MALI_DEPOT_DRAFT_REQUIRES_VACANT_UNIT");
}

async function verifyDraftAccounts(tx: DbTransaction, companyId: number, input: DraftInput) {
  const rows = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      sql`
    ${ledgerAccounts.companyId}=${companyId} AND ${ledgerAccounts.active} AND ${ledgerAccounts.deletedAt} IS NULL
    AND ${ledgerAccounts.id} IN (${input.prepaidAccountId},${input.expenseAccountId})
    AND coalesce(lower(${ledgerAccounts.subType}), '') <> 'group'
  `
    )
    .orderBy(ledgerAccounts.id)
    .for("share");
  const prepaid = rows.find(({ id }) => id === input.prepaidAccountId);
  const expense = rows.find(({ id }) => id === input.expenseAccountId);
  if (
    prepaid?.accountType !== "Asset" ||
    !/^prepaid rent\s*[-–]\s*mali$/i.test(prepaid.name.trim()) ||
    expense?.accountType !== "Indirect Expense" ||
    !/^rental expenses?\s*[-–]\s*mali$/i.test(expense.name.trim())
  ) {
    return refuse("MALI_DEPOT_DRAFT_ACCOUNTS_INVALID");
  }
}

export function saveMaliDepotContractDraft(companyId: number, actor: DepotActor, input: DraftInput) {
  return db.transaction(async (tx) => {
    await assertDepotOwner(tx, companyId, actor);
    const tenantName = input.tenantName.trim();
    if (!tenantName || tenantName.length > 160) return refuse("MALI_DEPOT_DRAFT_TENANT_INVALID");
    await verifyVacantDepot(tx, companyId, input.unitId);
    await verifyDraftAccounts(tx, companyId, input);
    const saved = await readDraft(tx, companyId);
    if (saved) {
      if (
        saved.unitId !== input.unitId ||
        saved.tenantName !== tenantName ||
        saved.prepaidAccountId !== input.prepaidAccountId ||
        saved.expenseAccountId !== input.expenseAccountId
      ) {
        return refuse("MALI_DEPOT_DRAFT_ALREADY_EXISTS");
      }
      return saved;
    }
    const [draft] = await tx
      .insert(maliDepotContractDrafts)
      .values({ ...input, companyId, tenantName, createdBy: actor.userId })
      .returning(draftFields);
    if (!draft) return refuse("MALI_DEPOT_DRAFT_NOT_SAVED");
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "create",
        tableName: "mali_depot_contract_drafts",
        recordId: companyId,
        reason: "Prepare Depot 1 for review without starting a rental contract",
        changes: { draft: { new: draft } },
      },
      tx
    );
    return draft;
  });
}
