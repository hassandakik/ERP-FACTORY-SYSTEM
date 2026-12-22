import { getRentalBillingDay, rentalBillingTerms } from "../rental/rentalPeriodService";
import { buildAllocationsForPayment, findEarliestOutstandingMonth } from "../rental/rentalPaymentAllocationService";
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { propertyContracts, propertyUnits } from "@shared/schema";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import type { PoolClient } from "pg";
import { connectorTransaction } from "./connectorTransaction";
import { localContract, payment } from "./moduleProperties";
import { digest, exact, mutation, one, propertiesAdmin } from "./moduleSupport";
import { pair, journal } from "./modulePosting";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { openPeriodRevision } from "./accountingMutationSupport";
import { RENTAL_MODULE_ACCOUNTS } from "../accounting/unifiedAccountingFoundation";
import { allocateRentalPaymentGroup } from "../rental/allocateRentalPaymentGroup";
import { deleteRentalPaymentGroupTx } from "../rental/rentalPaymentDeletionService";
import { autoTransferCounterpartiesForPaymentGroup } from "../rental/autoTransferScope";

type Row = {
  contractId: number;
  unitId: number;
  ledgerRowId: number;
  accountId: number;
  paymentDate: string;
  amount: string;
};
const names = RENTAL_MODULE_ACCOUNTS.PROPERTIES;
async function due(db: PoolClient, c: number, r: Row) {
  const tx = connectorTransaction(db);
  const day = await companyBusinessDate(c, tx);
  if (r.paymentDate > day) throw Error("Future receipt");
  const periodRevision = digest(await openPeriodRevision(tx, c, r.paymentDate));
  const t = await localContract(db, c, r.contractId);
  if (!t || t.unit_id !== r.unitId) throw Error("Contract changed");
  const { paid, expected } = await one<{ paid: string; expected: string }>(
    db,
    `select l.paid_amount paid,l.expected_amount expected from property_monthly_ledger l
 join ledger_accounts a on a.company_id=l.company_id and a.id=$5 and a.active and a.deleted_at is null and a.account_type in ('Cash','Bank') and coalesce(a.opening_balance_currency,'USD')='USD'
 join companies co on co.id=l.company_id and co.base_currency='USD'
 where l.company_id=$1 and l.contract_id=$2 and l.unit_id=$3 and l.id=$4 and l.module='PROPERTIES' and make_date(l.year,l.month,1)<=$6::date
 and l.paid_amount=coalesce((select sum(p.amount) from property_payments p where p.company_id=l.company_id and p.module=l.module and p.ledger_row_id=l.id and p.posting_status='POSTED'),0)
 and not exists(select from property_payments p where p.company_id=l.company_id and p.ledger_row_id=l.id and (p.posting_status<>'POSTED' or p.currency<>'USD')) for update of l,a`,
    [c, r.contractId, r.unitId, r.ledgerRowId, r.accountId, r.paymentDate]
  );
  const { id: incomeAccountId } = await one<{ id: number }>(
    db,
    "select id from ledger_accounts where company_id=$1 and name=$2 and account_type='Income' and active and deleted_at is null for share",
    [c, names.income]
  );
  return {
    tx,
    day,
    periodRevision,
    revision: digest([c, t]),
    beforePaid: exact(paid),
    expected: exact(expected),
    incomeAccountId,
  };
}
function entries(key: string, r: Row, income: number) {
  return pair(key, r.accountId, income, exact(r.amount)).map((j) => ({ ...j, accountKind: "ledger" }));
}
async function schedule(db: PoolClient, c: number, r: Row) {
  const tx = connectorTransaction(db);
  const [lease] = await tx
    .select()
    .from(propertyContracts)
    .where(and(eq(propertyContracts.companyId, c), eq(propertyContracts.id, r.contractId)));
  if (!lease) throw Error("Missing lease");
  const billing = getRentalBillingDay(lease.startDate, lease.id, rentalBillingTerms(lease));
  const start = await findEarliestOutstandingMonth(lease.id, billing, r.paymentDate, tx);
  await one(
    db,
    "select id from property_monthly_ledger where company_id=$1 and contract_id=$2 and id=$3 and year=$4 and month=$5",
    [c, lease.id, r.ledgerRowId, start.year, start.month]
  );
  const rows = await buildAllocationsForPayment(
    lease.id,
    start.year,
    start.month,
    r.amount,
    lease.rentalAmount,
    billing,
    r.paymentDate,
    tx
  );
  return rows.map(({ year, month, chunk }) => ({ year, month, amount: exact(chunk) }));
}
const receive = mutation(
  "rental_receive",
  propertiesAdmin,
  async (db, c, r: Row & { allocateMonths?: boolean; clientReference: string; reason: string }, actor) => {
    const { day, periodRevision, revision, tx, beforePaid, expected, incomeAccountId } = await due(db, c, r);
    const { contractId, unitId, ledgerRowId, accountId, paymentDate } = r;
    const allocations = r.allocateMonths ? await schedule(db, c, r) : undefined;
    const amount = exact(r.amount),
      afterPaid = new Decimal(beforePaid).plus(allocations?.[0]?.amount ?? amount).toFixed(2);
    if (new Decimal(afterPaid).gt(expected)) return null;
    const sourceKey = "rental-receipt:" + c + ":" + r.clientReference;
    const journals = entries(sourceKey, r, incomeAccountId);
    return {
      table: "property_payments",
      effect: {
        companyId: c,
        revision,
        sourceKey,
        ...(allocations ? { allocations } : {}),
        module: "properties",
        contractId,
        unitId,
        ledgerRowId,
        accountId,
        paymentDate,
        currency: "USD",
        amount,
        beforePaid,
        afterPaid,
        expected,
        periodRevision,
        companyBusinessDate: day,
        incomeAccountId,
        after: "POSTED",
        linkedTransfer: false,
        journals,
      },
      async save() {
        const { lease, unit } = await leaseDetails(tx, c, contractId, unitId);
        const group = await allocateRentalPaymentGroup(
          {
            companyId: c,
            contractCompanyId: c,
            module: "PROPERTIES",
            contract: lease,
            unit,
            cashAccountId: accountId,
            amount,
            paymentDate,
            clientDate: day,
            currency: "USD",
            exchangeRate: "1",
            notes: r.reason,
            incomeAccountName: names.income,
            shopExpenseAccountName: names.expense,
            clientRequestId: sourceKey,
            audit: { actor: { userId: actor.employeeId, username: "hmd-connector" }, trigger: "rental-receipt" },
          },
          tx
        );
        const row = group.scheduledRows[0];
        if (group.replayed || !group.postedNow || group.scheduledRows.length !== (allocations?.length ?? 1) || !row)
          throw Error("Unexpected allocation");
        await verifyAllocations(db, c, r, allocations, group);
        await verifyReceipt(db, c, r, row.id, { amount: allocations?.[0]?.amount ?? amount, afterPaid, journals });

        return row.id;
      },
    };
  }
);
const reverse = mutation(
  "rental_reverse",
  propertiesAdmin,
  async (db, c, r: { paymentId: number; reason: string }, actor) => {
    const receipt = await payment(db, c, r);
    if (!receipt.accountId) return null;
    const original = { ...receipt, accountId: receipt.accountId };
    const voucherId = original.voucherId;
    if (
      !voucherId ||
      original.status !== "POSTED" ||
      (await autoTransferCounterpartiesForPaymentGroup(c, r.paymentId)).length
    )
      return null;
    const { tx, periodRevision, beforePaid, incomeAccountId } = await due(db, c, original);
    const v = await one<{ version: string; group_id: string }>(
      db,
      `select v.xmin::text version,p.payment_group_id group_id from vouchers v join property_payments p on p.company_id=v.company_id and p.voucher_id=v.id where v.company_id=$1 and v.id=$2 and p.id=$3 and p.payment_group_id like 'PG2-%' and v.voucher_type='Receipt' and v.voucher_number like 'RENT-%'
 and not exists(select from property_payments q where q.company_id=p.company_id and q.id<>p.id and (q.payment_group_id=p.payment_group_id or q.voucher_id=v.id)) for update of v,p`,
      [c, voucherId, r.paymentId]
    );
    const afterPaid = new Decimal(beforePaid).minus(original.amount).toFixed(2);
    if (new Decimal(afterPaid).isNegative()) return null;
    const sourceKey = "rental-reverse:" + c + ":" + r.paymentId;
    const originalJournals = entries("rent:" + c + ":" + voucherId, original, incomeAccountId);
    await journal(db, c, voucherId, original.paymentDate, originalJournals);
    return {
      table: "property_payments",
      effect: {
        companyId: c,
        revision: original.revision,
        sourceKey,
        module: "properties",
        original,
        beforePaid,
        afterPaid,
        retiredVoucherId: voucherId,
        originalVoucherRevision: digest([v, originalJournals]),
        originalJournals,
        incomeAccountId,
        groupSize: 1,
        periodRevision,
        linkedTransfer: false,
        after: "retired",
      },
      async save() {
        const retired = await deleteRentalPaymentGroupTx(tx, {
          companyId: c,
          module: "PROPERTIES",
          paymentId: r.paymentId,
          actor: { userId: actor.employeeId, username: "hmd-connector" },
        });
        if (
          retired.deletedCount !== 1 ||
          retired.deletedPaymentIds[0] !== r.paymentId ||
          (await due(db, c, original)).beforePaid !== afterPaid
        )
          throw Error("Retirement mismatch");
        await one(
          db,
          "select id from vouchers where company_id=$1 and id=$2 and deleted_at is not null and not exists(select from property_payments where company_id=$1 and id=$3)",
          [c, voucherId, r.paymentId]
        );
        return r.paymentId;
      },
    };
  }
);
export const rentModules: RemainingBinding<unknown>[] = [receive, reverse];

async function verifyReceipt(
  db: PoolClient,
  c: number,
  r: Row,
  id: number,
  expected: { amount: string; afterPaid: string; journals: ReturnType<typeof entries> }
) {
  const { amount, afterPaid, journals } = expected;
  const { paymentDate } = r;
  const saved = await payment(db, c, { paymentId: id });
  if (!saved.voucherId || receiptDetailsChanged(saved, r, amount) || (await due(db, c, r)).beforePaid !== afterPaid)
    throw Error("Receipt changed");
  await journal(db, c, saved.voucherId, paymentDate, journals);
}

function receiptDetailsChanged(saved: Awaited<ReturnType<typeof payment>>, r: Row, amount: string) {
  const { ledgerRowId, accountId, contractId, unitId, paymentDate } = r;
  return (
    saved.status !== "POSTED" ||
    saved.amount !== amount ||
    saved.ledgerRowId !== ledgerRowId ||
    saved.accountId !== accountId ||
    saved.contractId !== contractId ||
    saved.unitId !== unitId ||
    saved.paymentDate !== paymentDate
  );
}

async function leaseDetails(
  tx: ReturnType<typeof connectorTransaction>,
  c: number,
  contractId: number,
  unitId: number
) {
  const [lease] = await tx
    .select()
    .from(propertyContracts)
    .where(and(eq(propertyContracts.companyId, c), eq(propertyContracts.id, contractId)));
  const [unit] = await tx
    .select()
    .from(propertyUnits)
    .where(and(eq(propertyUnits.companyId, c), eq(propertyUnits.id, unitId)));
  if (!lease || !unit) throw Error("Local lease required");

  return { lease, unit };
}

async function verifyAllocations(
  db: PoolClient,
  c: number,
  { contractId, unitId, accountId }: Row,
  allocations: Awaited<ReturnType<typeof schedule>> | undefined,
  group: Awaited<ReturnType<typeof allocateRentalPaymentGroup>>
) {
  const row = group.scheduledRows[0];
  if (allocations) {
    for (const [i, a] of allocations.entries()) {
      const item = group.scheduledRows[i];
      await one(
        db,
        `select p.id from property_payments p join property_monthly_ledger l on l.company_id=p.company_id and l.id=p.ledger_row_id and l.contract_id=p.contract_id and l.unit_id=p.unit_id and l.year=p.for_year and l.month=p.for_month where p.company_id=$1 and p.contract_id=$2 and p.unit_id=$3 and p.id=$4 and p.for_year=$5 and p.for_month=$6 and p.amount=$7 and p.posting_status='POSTED' and p.cash_account_id=$8 and p.voucher_id=(select voucher_id from property_payments where id=$9 and company_id=$1)`,
        [c, contractId, unitId, item.id, a.year, a.month, a.amount, accountId, row.id]
      );
    }
  }
}
