import type { PoolClient } from "pg";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import { propertyPayments } from "@shared/schema";
import Decimal from "decimal.js";
import { nextGuaranteeVoucherNumberTx } from "../../routes/rental/shared/guarantee-number";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { openPeriodRevision } from "./accountingMutationSupport";
import { connectorTransaction } from "./connectorTransaction";
import { digest, exact, lookup, mutation, one, propertiesAdmin, scoped } from "./moduleSupport";
import { journal, pair } from "./modulePosting";
async function position(db: PoolClient, c: number, { contractId }: { contractId: number }) {
  const args = [c, contractId];
  const t = await one<{
    unitId: number;
    guarantee: string;
    postedGuarantee: string;
    linked: boolean;
    posted: boolean;
    version: string;
  }>(
    db,
    `select t.unit_id "unitId",t.guarantee_amount guarantee,coalesce(t.guarantee_posted_amount,0) "postedGuarantee",t.guarantee_posted_to_statement posted,(t.is_internal or t.linked_company_id is not null) linked,t.xmin::text version
 from property_contracts t join property_units u on u.id=t.unit_id and u.company_id=t.company_id and u.module=t.module and u.active where t.company_id=$1 and t.id=$2 and t.module='PROPERTIES' and t.currency='USD' and t.status='ACTIVE' for update of t`,
    args
  );
  const rows = await db.query<{
    paymentId: number;
    date: string;
    amount: string;
    status: string;
    guarantee: boolean;
    unallocated: boolean;
    transferred: boolean;
    currency: string;
  }>(
    `select p.id "paymentId",p.payment_date::text date,p.amount,p.currency,p.posting_status status,(p.ledger_row_id is null and coalesce(p.notes,'') ilike '[Guarantee%') guarantee,
 p.ledger_row_id is null unallocated,
 exists(select 1 from inter_company_transfers x where x.from_company_id=p.company_id and x.source_payment_id=p.id and x.to_company_id<>p.company_id) transferred
 from property_payments p where p.company_id=$1 and p.contract_id=$2 and p.module='PROPERTIES' and p.unit_id=$3 and p.posting_status<>'VOID' order by p.id desc limit 101`,
    [...args, t.unitId]
  );
  if (rows.rows.length > 100 || rows.rows.some((x) => x.currency !== "USD")) throw Error("Unsupported rental history");
  const allocations = rows.rows.map(({ paymentId, date, amount, status, guarantee, transferred }) => ({
    paymentId,
    date,
    amount: exact(amount),
    status,
    guarantee,
    transferred,
  }));
  const sums = await one<{ prepaid: string; advance: string }>(
    db,
    `select coalesce(sum(expected_amount) filter(where used_prepaid_account),0) prepaid,coalesce(sum(expected_amount) filter(where used_advance_account),0) advance from property_monthly_ledger where company_id=$1 and contract_id=$2 and unit_id=$3 and module='PROPERTIES'`,
    [...args, t.unitId]
  );
  return {
    posted: t.posted || rows.rows.some((row) => row.unallocated),
    view: scoped(
      c,
      {
        contractId,
        unitId: t.unitId,
        currency: "USD",
        guarantee: exact(t.guarantee),
        postedGuarantee: exact(t.postedGuarantee),
        linked: t.linked,
        allocations,
        prepaid: exact(sums.prepaid),
        advance: exact(sums.advance),
      },
      [t, allocations, sums]
    ),
  };
}
type Receipt = {
  contractId: number;
  unitId: number;
  paymentDate: string;
  accountId: number;
  amount: string;
  clientReference: string;
  reason: string;
};
const receive = mutation("guarantee_receive", propertiesAdmin, async (db, c, r: Receipt, actor) => {
  const context = await guaranteeContext(db, c, r);
  if (!context) return null;
  const { tx, view, amount, periodRevision, depositAccountId } = context;
  const { contractId, unitId, paymentDate, accountId } = r;
  const sourceKey = "guarantee:" + c + ":" + r.clientReference;
  const entries = pair(sourceKey, accountId, depositAccountId, amount);
  const effect = {
    companyId: c,
    revision: view.revision,
    sourceKey,
    contractId,
    unitId,
    paymentDate,
    accountId,
    depositAccountId,
    amount,
    currency: "USD",
    periodRevision,
    journals: entries.map((j) => ({ ...j, accountKind: "ledger" })),
  };
  return {
    table: "property_payments",
    effect,
    async save() {
      const narration = "Guarantee Received - Contract #" + contractId + " - " + r.reason;
      const result = await postErpVoucherTx(tx, {
        companyId: c,
        voucherType: "Journal",
        voucherDate: paymentDate,
        description: narration,
        currency: "USD",
        lines: [
          { ledgerAccountId: accountId, debit: amount, narration },
          { ledgerAccountId: depositAccountId, credit: amount, narration },
        ],
        voucherNumber: await nextGuaranteeVoucherNumberTx(tx, { companyId: c, contractId, kind: "GUAR-CASH" }),
        source: { type: "rental-guarantee-cash", id: contractId + ":" + sourceKey },
        actor: { userId: actor.employeeId, username: "hmd-connector", reason: r.reason },
      });
      if (result.replayed) throw Error("Existing guarantee");
      const voucherId = result.voucher.id;
      await one(
        db,
        "update property_contracts set guarantee_posted_to_statement=true,guarantee_posted_amount=$3 where company_id=$1 and id=$2 and not guarantee_posted_to_statement returning id",
        [c, contractId, amount]
      );
      const [saved] = await tx
        .insert(propertyPayments)
        .values({
          companyId: c,
          module: "PROPERTIES",
          contractId,
          unitId,
          cashAccountId: accountId,
          amount,
          paymentDate,
          voucherId,
          forYear: Number(paymentDate.slice(0, 4)),
          forMonth: Number(paymentDate.slice(5, 7)),
          notes: "[Guarantee Received] " + r.reason,
        })
        .returning();
      await journal(db, c, voucherId, paymentDate, entries);
      if (!new Decimal(saved.amount).eq(amount) || saved.ledgerRowId !== null) throw Error("Guarantee mismatch");
      return saved.id;
    },
  };
});
export const guaranteeModules: RemainingBinding<unknown>[] = [
  lookup(
    "rental_position",
    propertiesAdmin,
    async (db, c, r: { contractId: number }) => (await position(db, c, r)).view
  ),
  receive,
];

async function guaranteeContext(db: PoolClient, c: number, r: Receipt) {
  const { posted, view } = await position(db, c, r);
  const { unitId, paymentDate, accountId } = r;
  const tx = connectorTransaction(db),
    amount = exact(r.amount);
  if (
    view.linked ||
    posted ||
    view.postedGuarantee !== "0.00" ||
    view.unitId !== unitId ||
    view.guarantee !== amount ||
    view.allocations.some((a) => a.guarantee) ||
    paymentDate > (await companyBusinessDate(c, tx))
  )
    return null;
  const periodRevision = digest(await openPeriodRevision(tx, c, paymentDate));
  await one(
    db,
    `select a.id from ledger_accounts a join companies c on c.id=a.company_id and c.base_currency='USD' where a.company_id=$1 and a.id=$2 and a.active and a.account_type='Cash' and a.deleted_at is null and not a.is_hidden and coalesce(a.opening_balance_currency,'USD')='USD' for share`,
    [c, accountId]
  );
  const { id: depositAccountId } = await one<{ id: number }>(
    db,
    "select id from ledger_accounts where company_id=$1 and code='TENANT-DEP' and account_type='Liability' and active and deleted_at is null for share",
    [c]
  );

  return { tx, view, amount, periodRevision, depositAccountId };
}
