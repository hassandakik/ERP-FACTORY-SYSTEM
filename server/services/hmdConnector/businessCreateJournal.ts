import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { assertPostingLedgerLeavesTx } from "../accounting/postableLedgerAccountPolicy";
import { buildGenericVoucherPostingRequest } from "../accounting/genericVoucherPosting";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { databasePostingDependencies, openPeriodRevision } from "./accountingMutationSupport";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { createDatabaseVoucherReversalLoader } from "../accounting/databaseVoucherReversalLoader";
import { isSystemResolvedAccountCode } from "../accounting/system-accounts/systemAccounts";
import { line } from "./businessReverse";

const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength }) as const;
const entry = closedObject(
  {
    accountId: { type: "integer", minimum: 1, maximum: 2147483647 },
    side: { type: "string", enum: ["debit", "credit"], maxLength: 6 },
    amount: text(16),
    narration: text(255),
  },
  ["accountId", "side", "amount"]
);
export const journalSchema = closedObject({
  date: text(10),
  reference: text(48),
  description: text(180),
  lines: { type: "array", minItems: 2, maxItems: 250, items: entry },
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
type Row = { accountId: number; side: string; amount: string; narration?: string };
async function loadJournalAccounts(
  db: PoolClient,
  employeeId: string,
  companyId: number,
  resource: string,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, employeeId);
  const { date, reference, description, lines } = input as {
    date: string;
    reference: string;
    description: string;
    lines: Row[];
  };
  if (
    isPhase9LanPrimary() ||
    !description.trim() ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date > (await companyBusinessDate(companyId, tx)) ||
    !/^[A-Za-z0-9_-]+$/.test(reference)
  )
    reject();
  await openPeriodRevision(tx, companyId, date);
  const ids = [...new Set(lines.map((l) => l.accountId))];
  const accounts = await db.query<{ id: number; code: string; name: string }>(
    `select a.id,a.code,a.name from ledger_accounts a where a.company_id=$1 and a.id=any($2::int[]) and a.active and not a.is_hidden and a.deleted_at is null and a.account_type in ('Asset','Liability','Income','Expense','Direct Expense','Indirect Expense') and not exists(select 1 from customers c where c.company_id=$1 and c.ledger_account_id=a.id) order by a.id for share of a`,
    [companyId, ids]
  );
  if (
    ids.length < 2 ||
    accounts.rowCount !== ids.length ||
    accounts.rows.some((a) => isSystemResolvedAccountCode(a.code))
  )
    reject();
  await assertPostingLedgerLeavesTx(tx, companyId, ids);
  return { companyId, resource, tx, actor, date, reference, description, lines, accounts };
}
export async function createJournalPlan(
  db: PoolClient,
  employeeId: string,
  companyId: number,
  resource: string,
  input: Json
) {
  const journalAccountsState = await loadJournalAccounts(db, employeeId, companyId, resource, input);
  const { tx, actor, date, reference, description, lines, accounts } = journalAccountsState;
  const entries = lines.map((l) => {
    if (!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(l.amount)) reject();
    return {
      ledgerAccountId: l.accountId,
      ...(l.narration ? { narration: l.narration } : {}),
      debitAmount: l.side === "debit" ? l.amount : "0",
      creditAmount: l.side === "credit" ? l.amount : "0",
    };
  });
  const { request } = buildGenericVoucherPostingRequest({
    companyId,
    clientRequestId: "hmd-journal-" + companyId + "-" + reference,
    voucher: { voucherType: "Journal", voucherDate: date, currency: "USD", description },
    entries,
    exchangeRate: null,
    actor,
  });
  const sourceModule = resource.startsWith("factory.") ? "FACTORY" : "ERP";
  const summary = {
    accounts: accounts.rows,
    lines,
    sourceModule,
    currency: "USD",
    total: String(request.voucher.totalAmount),
  };
  async function apply() {
    const result = await postBalancedVoucherTx(
      tx,
      { ...request, voucher: { ...request.voucher, sourceModule } },
      databasePostingDependencies
    );
    if (result.replayed) reject();
    const voucherId = Number((result.voucher as { id: number }).id);
    const saved = await createDatabaseVoucherReversalLoader().loadOriginalForUpdate({ tx, companyId, voucherId });
    if (
      !saved ||
      saved.voucher.sourceModule !== sourceModule ||
      saved.voucher.optional ||
      saved.voucher.deletedAt ||
      JSON.stringify(saved.entries.map(line)) !== JSON.stringify(entries.map(line))
    )
      reject();
    return "journal-create-" + companyId + "-" + voucherId;
  }
  return { summary, revision: JSON.stringify(request), apply };
}
