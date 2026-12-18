/** Copy steps of the reviewed HADI rental unlink: one source rental becomes an ERP history-only rental. */
import { and, eq } from "drizzle-orm";
import {
  propertyContracts,
  propertyUnits,
  propertyMonthlyLedger,
  propertyPayments,
  propertyUnitDocuments,
  type vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { writeAuditEvent } from "../audit";
import { historyGroupId, RENTAL_HISTORY_STATUS } from "./hadiRentalUnlinkPolicy";
import { defined } from "@shared/defined";

export class RentalUnlinkConflict extends Error {
  readonly status = 409;
}
export function check(condition: unknown, message: string): void {
  if (!condition) throw new RentalUnlinkConflict(message);
}
export const sum = (values: (string | null)[]) =>
  values.reduce((total, value) => total.plus(toMoney(value ?? 0)), new MoneyDecimal(0));

type SourceRental = { contract: typeof propertyContracts.$inferSelect; unit: typeof propertyUnits.$inferSelect };
type MonthRow = typeof propertyMonthlyLedger.$inferSelect;
type PaymentRow = typeof propertyPayments.$inferSelect;
export type UnlinkCopyPlan = {
  months: MonthRow[];
  payments: PaymentRow[];
  documents: Array<typeof propertyUnitDocuments.$inferSelect>;
  proof: ReadonlyMap<number, Pick<typeof vouchers.$inferSelect, "id" | "deletedAt" | "optional">>;
};
type CopyTarget = { contractId: number; unitId: number };
type UnlinkActor = { userId: string; username: string };

async function copyMonthsTx(tx: DbTransaction, plan: UnlinkCopyPlan, sourceContractId: number, target: CopyTarget) {
  const newMonths = new Map<number, number>();
  const sourceMonths = plan.months.filter((m) => m.contractId === sourceContractId);
  for (const m of sourceMonths) {
    const { id: originalId, ...data } = m;
    const v = m.accrualVoucherId === null ? undefined : plan.proof.get(m.accrualVoucherId);
    const [newMonth] = await tx
      .insert(propertyMonthlyLedger)
      .values({
        ...data,
        companyId: 1,
        module: "ERP",
        contractId: target.contractId,
        unitId: target.unitId,
        accrualVoucherId: v && !v.deletedAt && !v.optional ? v.id : null,
      })
      .returning();
    newMonths.set(originalId, newMonth.id);
  }
  return { sourceMonths, newMonths };
}

async function copyPaymentsTx(
  tx: DbTransaction,
  sourcePayments: PaymentRow[],
  newMonths: ReadonlyMap<number, number>,
  target: CopyTarget
): Promise<void> {
  if (sourcePayments.length)
    await tx.insert(propertyPayments).values(
      sourcePayments.map((p) => {
        const { id: originalId, ...data } = p;
        return {
          ...data,
          companyId: 1,
          module: "ERP",
          contractId: target.contractId,
          unitId: target.unitId,
          ledgerRowId: defined(newMonths.get(defined(p.ledgerRowId, "payment ledger row")), "copied ledger row"),
          voucherId: null,
          cashAccountId: null,
          postingStatus: RENTAL_HISTORY_STATUS,
          postedAt: null,
          paymentGroupId: historyGroupId(originalId, defined(p.voucherId, "payment voucher")),
        };
      })
    );
}

async function detachAndVerifyTx(
  tx: DbTransaction,
  sourceContractId: number,
  newContractId: number,
  source: { months: MonthRow[]; payments: PaymentRow[] }
): Promise<void> {
  // Only the original contract's sharing relationship changes. Its
  // original history, voucher pointers and all accounting journals stay.
  const detached = await tx
    .update(propertyContracts)
    .set({ linkedCompanyId: null })
    .where(
      and(
        eq(propertyContracts.id, sourceContractId),
        eq(propertyContracts.companyId, 13),
        eq(propertyContracts.linkedCompanyId, 1)
      )
    )
    .returning({ id: propertyContracts.id });
  check(detached.length === 1, "Source rental changed while unlinking.");
  const savedMonths = await tx
    .select()
    .from(propertyMonthlyLedger)
    .where(eq(propertyMonthlyLedger.contractId, newContractId));
  const savedHistory = await tx.select().from(propertyPayments).where(eq(propertyPayments.contractId, newContractId));
  check(
    savedMonths.length === source.months.length &&
      savedHistory.length === source.payments.length &&
      sum(savedMonths.map((m) => m.expectedAmount)).eq(sum(source.months.map((m) => m.expectedAmount))) &&
      sum(savedMonths.map((m) => m.paidAmount)).eq(sum(source.months.map((m) => m.paidAmount))) &&
      sum(savedHistory.map((p) => p.amount)).eq(sum(source.payments.map((p) => p.amount))) &&
      savedHistory.every(
        (p) => p.postingStatus === RENTAL_HISTORY_STATUS && p.voucherId === null && p.cashAccountId === null
      ),
    "Historical statement verification failed. Nothing changed."
  );
}

async function auditUnlinkTx(
  tx: DbTransaction,
  ctx: { actor: UnlinkActor; planHash: string; unitNumber: string },
  ids: { sourceContractId: number; sourceUnitId: number; newContractId: number },
  copied: { sourceMonths: MonthRow[]; newMonths: ReadonlyMap<number, number>; sourcePayments: PaymentRow[] }
): Promise<void> {
  const { actor, planHash } = ctx;
  const { sourceContractId, sourceUnitId } = ids;
  const { sourceMonths, newMonths, sourcePayments } = copied;
  await writeAuditEvent(
    {
      ...actor,
      companyId: 1,
      action: "create",
      tableName: "property_contracts",
      recordId: ids.newContractId,
      recordIdentifier: ctx.unitNumber,
      changes: {
        unlink: {
          new: {
            sourceContractId,
            sourceUnitId,
            sourceCompany: 13,
            planHash,
            sourceMonths: sourceMonths.map((m) => ({
              id: m.id,
              accrualVoucherId: m.accrualVoucherId,
              newId: newMonths.get(m.id),
            })),
            sourcePaymentIds: sourcePayments.map((p) => p.id),
            originalVoucherIds: sourcePayments.map((p) => p.voucherId),
            nonPosting: true,
          },
        },
      },
    },
    tx
  );
  await writeAuditEvent(
    {
      ...actor,
      companyId: 13,
      action: "update",
      tableName: "property_contracts",
      recordId: sourceContractId,
      recordIdentifier: ctx.unitNumber,
      changes: {
        linkedCompanyId: { old: 1, new: null },
        detachedContract: { new: { companyId: 1, contractId: ids.newContractId, planHash } },
      },
    },
    tx
  );
}

/** Copies one reviewed source rental into the ERP company as history only, detaches the source and audits both. */
export async function copySourceRentalTx(
  tx: DbTransaction,
  plan: UnlinkCopyPlan,
  { contract, unit }: SourceRental,
  ctx: { actor: UnlinkActor; planHash: string }
) {
  const { id: sourceUnitId, ...unitData } = unit;
  const { id: sourceContractId, ...contractData } = contract;
  const [newUnit] = await tx
    .insert(propertyUnits)
    .values({ ...unitData, companyId: 1, module: "ERP", unitType: "SHOP" })
    .returning();
  const [newContract] = await tx
    .insert(propertyContracts)
    .values({ ...contractData, companyId: 1, module: "ERP", unitId: newUnit.id, linkedCompanyId: null })
    .returning();
  const target = { contractId: newContract.id, unitId: newUnit.id };
  const { sourceMonths, newMonths } = await copyMonthsTx(tx, plan, sourceContractId, target);
  const sourcePayments = plan.payments.filter((p) => p.contractId === sourceContractId);
  await copyPaymentsTx(tx, sourcePayments, newMonths, target);
  for (const doc of plan.documents.filter((d) => d.unitId === sourceUnitId)) {
    await tx
      .insert(propertyUnitDocuments)
      .values({ ...doc, id: undefined, companyId: 1, module: "ERP", unitId: newUnit.id });
  }
  await detachAndVerifyTx(tx, sourceContractId, newContract.id, { months: sourceMonths, payments: sourcePayments });
  await auditUnlinkTx(
    tx,
    { ...ctx, unitNumber: unit.unitNumber },
    { sourceContractId, sourceUnitId, newContractId: newContract.id },
    { sourceMonths, newMonths, sourcePayments }
  );
  return { sourceContractId, contractId: newContract.id, unitId: newUnit.id };
}
