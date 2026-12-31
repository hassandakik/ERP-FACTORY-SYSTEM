import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import {
  bankAccounts,
  companies,
  factoryDaybookEntries,
  factoryFxAgentWallets,
  intercompanyRelationshipPolicies,
  factorySettings,
  ledgerAccounts,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import type { SplitVoucherInput, SplitVoucherPeriod } from "@shared/splitVoucherSchedule";
import type { DbTransaction } from "../../../db";
import { sha256Hex } from "../../../lib/sha256";
import { PostingValidationError, postBalancedVoucherTx } from "../centralPostingEngine";
import { buildManualJournalPostingRequest } from "../manualJournalPosting";
import { buildPaymentReceiptPostingRequest } from "../payment-receipt/paymentReceiptPosting";
import { createDatabasePostingDependencies } from "../database-posting-dependencies/databasePostingDependencies";
import { assertPostingLedgerLeavesTx } from "../postableLedgerAccountPolicy";

const dependencies = createDatabasePostingDependencies();

export function refuse(message: string): never {
  throw new PostingValidationError("SPLIT_VOUCHER_INVALID", message);
}

async function assertSplitCompany(tx: DbTransaction, input: SplitVoucherInput) {
  const [company] = await tx.select().from(companies).where(eq(companies.id, input.companyId));
  if (!company || (company.baseCurrency ?? "USD").toUpperCase() !== "USD") {
    refuse("Split vouchers require a USD-base company");
  }
  // Retail permits manual payments and system-owned journals, but not manual journals.
  if (company.companyType === "retail" && input.voucherType !== "Payment") {
    refuse("Create Retail split vouchers from the Payments tab");
  }
}
async function assertBankAccount(tx: DbTransaction, input: SplitVoucherInput) {
  const [bank] = await tx
    .select()
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.companyId, input.companyId),
        eq(bankAccounts.id, input.cashAccountId),
        eq(bankAccounts.active, true),
        isNull(bankAccounts.deletedAt)
      )
    );
  if (!bank) refuse("Choose an active bank account");
}
async function assertSplitLedgers(tx: DbTransaction, input: SplitVoucherInput, requireCash: boolean) {
  const ids = [input.expenseAccountId];
  if (input.prepaidAccountId) ids.push(input.prepaidAccountId);
  if (requireCash && input.cashAccountType === "ledger") ids.push(input.cashAccountId);
  if (new Set(ids).size !== ids.length) refuse("Choose different accounting accounts");
  await assertPostingLedgerLeavesTx(tx, input.companyId, ids);
  await assertOrdinarySplitLedgers(tx, input.companyId, ids);
  const rows = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, input.companyId),
        inArray(ledgerAccounts.id, ids),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  assertSplitLedgerTypes(rows, input, requireCash);
}
async function assertOrdinarySplitLedgers(tx: DbTransaction, companyId: number, ids: number[]) {
  const [wallet] = await tx
    .select({ id: factoryFxAgentWallets.id })
    .from(factoryFxAgentWallets)
    .where(and(eq(factoryFxAgentWallets.companyId, companyId), inArray(factoryFxAgentWallets.ledgerAccountId, ids)))
    .limit(1);
  if (wallet) refuse("FX wallet accounts require their dedicated payment workflow");
  const [relationship] = await tx
    .select({ id: intercompanyRelationshipPolicies.id })
    .from(intercompanyRelationshipPolicies)
    .where(
      or(
        and(
          eq(intercompanyRelationshipPolicies.sourceCompanyId, companyId),
          inArray(intercompanyRelationshipPolicies.sourceReceivableAccountId, ids)
        ),
        and(
          eq(intercompanyRelationshipPolicies.destinationCompanyId, companyId),
          inArray(intercompanyRelationshipPolicies.destinationPayableAccountId, ids)
        )
      )
    )
    .limit(1);
  if (relationship) refuse("Intercompany accounts require their dedicated paired posting workflow");
}
function assertSplitLedgerTypes(
  rows: Array<{ id: number; accountType: string }>,
  input: SplitVoucherInput,
  requireCash: boolean
) {
  const kind = (id: number | null) => rows.find((row) => row.id === id)?.accountType;
  if (!["Expense", "Indirect Expense", "Direct Expense"].includes(kind(input.expenseAccountId) ?? ""))
    refuse("Choose an active expense ledger");
  if (input.mode === "prepaid" && kind(input.prepaidAccountId) !== "Asset")
    refuse("Choose an active prepaid asset ledger");
  if (requireCash && input.cashAccountType === "ledger" && !["Cash", "Bank"].includes(kind(input.cashAccountId) ?? ""))
    refuse("Choose an active cash or bank ledger");
}
export async function validateSplitAccounts(tx: DbTransaction, input: SplitVoucherInput, requireCash = true) {
  await assertSplitCompany(tx, input);
  await assertSplitLedgers(tx, input, requireCash);
  if (requireCash && input.cashAccountType === "bank") await assertBankAccount(tx, input);
}

export async function upfrontFingerprint(tx: DbTransaction, companyId: number, voucherId: number) {
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)))
    .for("update");
  const [reversal] = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(eq(vouchers.companyId, companyId), eq(vouchers.reversalOfVoucherId, voucherId), isNull(vouchers.deletedAt))
    );
  if (!voucher || voucher.optional || voucher.deletedAt || reversal)
    refuse("The original prepaid voucher is no longer active");
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, voucherId))
    .orderBy(asc(voucherEntries.id));
  return sha256Hex(JSON.stringify({ voucher, entries }));
}

type PostingPlan = { id: number; input: SplitVoucherInput; createdBy: string };

function prepaidId(input: SplitVoucherInput): number {
  if (input.prepaidAccountId === null) refuse("Choose a prepaid asset account");
  return input.prepaidAccountId;
}

function journalLegs(input: SplitVoucherInput, amount: string, upfront: boolean) {
  const debitId = upfront ? prepaidId(input) : input.expenseAccountId;
  const creditType = !upfront && input.mode === "prepaid" ? "ledger" : input.cashAccountType;
  const creditId = !upfront && input.mode === "prepaid" ? prepaidId(input) : input.cashAccountId;
  return [
    { type: "DR" as const, accountType: "ledger", accountId: debitId, amount },
    { type: "CR" as const, accountType: creditType, accountId: creditId, amount },
  ];
}

function usesPaymentVoucher(input: SplitVoucherInput, upfront: boolean) {
  return (
    input.voucherType === "Payment" &&
    (upfront || (input.mode === "scheduled" && input.scheduledPaymentVoucher === true))
  );
}

async function buildSplitPosting(plan: PostingPlan, period: SplitVoucherPeriod, upfront: boolean) {
  const { input } = plan;
  const key = `split-${plan.id}-${upfront ? "upfront" : period.date}`;
  const common = {
    companyId: input.companyId,
    voucherDate: period.date,
    notes: input.description,
    currency: "USD",
    clientRequestId: key,
    actor: { userId: plan.createdBy, username: "split-voucher", reason: key },
  };
  const isPayment = usesPaymentVoucher(input, upfront);
  const built = isPayment
    ? await buildPaymentReceiptPostingRequest({
        ...common,
        voucherType: "Payment",
        paymentAccountType: input.cashAccountType,
        paymentAccountId: input.cashAccountId,
        entries: [
          {
            accountType: "ledger",
            accountId: upfront ? prepaidId(input) : input.expenseAccountId,
            amount: period.amount,
          },
        ],
        resolveTarget: async (type, id) => (type === "bank" ? { bankAccountId: id } : { ledgerAccountId: id }),
      })
    : buildManualJournalPostingRequest({ ...common, entries: journalLegs(input, period.amount, upfront) });
  built.request.source = { sourceType: "split-voucher", sourceId: key, idempotencyKey: key };
  return built.request;
}

export async function postSplitVoucher(
  tx: DbTransaction,
  plan: PostingPlan,
  period: SplitVoucherPeriod,
  upfront = false
) {
  const request = await buildSplitPosting(plan, period, upfront);
  const result = await postBalancedVoucherTx(tx, request, dependencies);
  if (!result.replayed) {
    const [settings] = await tx
      .select({ companyId: factorySettings.companyId })
      .from(factorySettings)
      .where(eq(factorySettings.companyId, plan.input.companyId));
    if (settings) {
      const voucher = result.voucher;
      await tx.insert(factoryDaybookEntries).values({
        companyId: plan.input.companyId,
        txDate: voucher.voucherDate,
        txType: usesPaymentVoucher(plan.input, upfront) ? "PAYMENT" : "JOURNAL",
        referenceId: voucher.id,
        referenceTable: "vouchers",
        description: voucher.description || plan.input.description,
        currencyCode: "USD",
        amountCurrency: voucher.totalAmount,
        amountUsd: voucher.totalAmount,
        fxRateToUsd: "1",
        createdBy: null,
      });
    }
  }
  return { voucherId: result.voucher.id, voucherNumber: result.voucher.voucherNumber };
}
