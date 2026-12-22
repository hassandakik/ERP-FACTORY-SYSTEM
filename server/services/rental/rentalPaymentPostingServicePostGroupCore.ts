import { validatePrepaidBalance } from "./prepaidBalance";
// Extracted from ./rentalPaymentPostingService.ts to keep that module under the source-size cap.
import { db } from "../../db";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import { findOrCreateLedgerAccount, type RentalModule } from "../../routes/rental/shared";
import { shouldSettleAccruedRentPayable } from "./rentalPaymentClassification";
import { isRentRecognitionHeld } from "./rentRecognitionHold";
import { postAccrualPassTx } from "../../routes/rental/shared/accrual-posting";
import type { RentalContractRef, RentalPostingError, RentalUnitRef } from "./rentalPaymentPostingServiceTypes";
import { loadRentalPaymentGroupForPosting } from "./loadRentalPaymentGroupForPosting";
import { postShopRentPaymentGroup } from "./shopRentPaymentGroupPosting";
import { postRentIncomeReceiptGroup } from "./postRentIncomeReceiptGroup";
import {
  shopBillingSchedule,
  isKitweCalendarContract,
  bookedPayableSettlement,
  allocationDueDate,
  isAllocationDue,
  prepaidRecognitionVoucherDate,
} from "./bookedPayableSettlement";

// ── Core accounting engine ────────────────────────────────────────────────────

/**
 * Creates and posts one payment group's accounting inside a provided
 * transaction. Shared by createRentalPaymentGroup and postScheduledGroup.
 * Returns the created voucherId (or null if no cashAccountId).
 */
export async function postGroupCore(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  opts: {
    companyId: number;
    module: RentalModule;
    contract: RentalContractRef;
    unit: RentalUnitRef | null;
    cashAccountId: number | null;
    allocs: Array<{
      forYear: number;
      forMonth: number;
      chunk: string;
      ledgerRowId: number | null;
    }>;
    totalAmountStr: string;
    paymentDate: string;
    asOfDate: string;
    currency: string;
    /** ERP TRANSACTION_PER_BASE rate (foreign-per-USD). "1" for USD contracts. */
    exchangeRate: string;
    narration: string;
    shopExpenseAccountName: string;
    incomeAccountName: string;
    isSharedPayment?: boolean;
    groupId: string;
  }
): Promise<number | null> {
  const rentalPaymentGroupForPosting = await loadRentalPaymentGroupForPosting(opts, tx);
  const {
    companyId,
    mod,
    contract,
    cashAccountId,
    allocs,
    totalAmountStr,
    paymentDate,
    currency,
    narration,
    shopExpenseAccountName,
    incomeAccountName,
    groupId,
    line,
    post,
    isShop,
  } = rentalPaymentGroupForPosting;

  if (isShop) {
    const { terms, billingDay } = shopBillingSchedule(contract);

    let accrualAmt = new Decimal(0);
    let advanceAmt = new Decimal(0);
    // A new due month is fully recognized at first partial payment, with the
    // unpaid balance posted to AP; not just the small cash amount received.
    let advanceExpectedAmt = new Decimal(0);
    let prepaidAmt = new Decimal(0);

    const accrualLedgerIds: number[] = [];
    const bookedPayable = bookedPayableSettlement({ companyId, mod, currency, contract, terms });
    const advanceLedgerIds: number[] = [];
    const prepaidLedgerIds: number[] = [];

    for (const alloc of allocs) {
      const chunk = new Decimal(alloc.chunk);
      const due = isAllocationDue(alloc, billingDay, paymentDate, contract, terms);

      if (!due) {
        prepaidAmt = prepaidAmt.plus(chunk);
        if (alloc.ledgerRowId) prepaidLedgerIds.push(alloc.ledgerRowId);
        continue;
      }
      // A non-null monthly accrual link does NOT establish an AP liability.
      // It may point to a prepaid/advance recognition journal, a deleted
      // voucher, or a control account in a different company. Confirm an
      // actual live credit to this payer's Accrued Rent Payable before
      // debiting that account in the payment voucher.
      let wasAccrued = false;
      if (alloc.ledgerRowId) {
        const loadEvidence = async () => {
          const evidence = (
            await tx.execute(sql`
          SELECT ml.id, ml.notes, ml.expected_amount, ml.paid_amount,
            ml.used_prepaid_account, ml.used_advance_account, ml.accrual_voucher_id,
            v.id IS NOT NULL AS accrual_live,
            EXISTS (
              SELECT 1 FROM voucher_entries ve
              JOIN ledger_accounts la ON la.id=ve.ledger_account_id
                AND la.company_id=${companyId} AND la.deleted_at IS NULL
              WHERE ve.company_id=${companyId} AND ve.voucher_id=v.id
                AND ve.credit_amount::numeric > 0
                AND la.account_type='Liability'
                AND (
                  la.name='Accrued Rent Payable'
                  OR EXISTS (SELECT 1 FROM audit_log a WHERE a.company_id=la.company_id AND a.record_id=la.id
                    AND a.table_name='ledger_accounts' AND a.action='update' AND a.changes->'name'->>'old'='Accrued Rent Payable')
                  OR la.code='ACC-RENT-PAY' OR la.code LIKE 'ACC-RENT-PAY-%'
                  OR la.code='ACCR-RENT-PAY' OR la.code LIKE 'ACCR-RENT-PAY-%'
                )
            ) AS credited_payable
          FROM property_monthly_ledger ml
          LEFT JOIN vouchers v ON v.id=ml.accrual_voucher_id
            AND v.company_id=${companyId} AND v.deleted_at IS NULL
            AND v.optional=FALSE
          WHERE ml.id=${alloc.ledgerRowId}
            AND ml.company_id=${contract.companyId}
            AND ml.contract_id=${contract.id}
            AND ml.year=${alloc.forYear} AND ml.month=${alloc.forMonth}
          LIMIT 1
        `)
          ).rows as Array<{
            id: number;
            notes: string | null;
            accrual_live: boolean;
            credited_payable: boolean;
            expected_amount: string;
            paid_amount: string;
            used_prepaid_account: boolean;
            used_advance_account: boolean;
            accrual_voucher_id: number | null;
          }>;
          if (evidence.length !== 1) {
            throw new Error("RENTAL_PAYMENT_MONTH_LINK_CHANGED");
          }
          return evidence;
        };
        const evidence = await loadEvidence();
        wasAccrued = shouldSettleAccruedRentPayable({
          dueOnPaymentDate: due,
          accrualVoucherLive: evidence[0].accrual_live,
          creditedAccruedPayable: evidence[0].credited_payable,
          recognitionHold: isRentRecognitionHeld(evidence[0].notes),
        });
        const recognitionContractId = () => (isKitweCalendarContract(companyId, contract.id) ? 52 : undefined);
        const ledgerRowId = alloc.ledgerRowId;
        const verifyEvidence = async () => {
          if (
            !wasAccrued &&
            evidence[0].used_prepaid_account &&
            evidence[0].accrual_voucher_id === null &&
            !isRentRecognitionHeld(evidence[0].notes) &&
            toMoney(evidence[0].paid_amount).gt("0.005")
          ) {
            // Prepaid month becomes due while another payment is being made.
            // Recognize only the original, live PRE-BILLING payment into
            // expense; establish AP for the remaining rent, then settle the
            // new payment against AP in THIS transaction. No unrelated rent
            // months are accrued, and no existing voucher is modified.
            const prior = toMoney(evidence[0].paid_amount).toDecimalPlaces(2);
            const expected = toMoney(evidence[0].expected_amount).toDecimalPlaces(2);
            const dueDate = allocationDueDate(alloc, billingDay, contract, terms);
            const paidBeforeBilling = (
              await tx.execute(sql`
            SELECT COALESCE(SUM(p.amount::numeric),0) AS amount
            FROM property_payments p
            JOIN vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
              AND v.deleted_at IS NULL AND v.optional=FALSE
            WHERE p.ledger_row_id=${alloc.ledgerRowId} AND p.company_id=${companyId}
              AND p.posting_status='POSTED'
              AND p.payment_date < ${dueDate}::date
          `)
            ).rows as Array<{ amount: string }>;
            const actualPrepaid = toMoney(paidBeforeBilling[0]?.amount ?? 0).toDecimalPlaces(2);
            const remainingPayable = expected.minus(actualPrepaid);
            validatePrepaidBalance(actualPrepaid, prior, remainingPayable, chunk);
            const expenseId = await findOrCreateLedgerAccount(
              tx,
              companyId,
              shopExpenseAccountName,
              "Indirect Expense",
              "SHOP-RENT-EXP"
            );
            const prepaidId = await findOrCreateLedgerAccount(tx, companyId, "Prepaid Rent", "Asset", "PREP-RENT");
            const payableId = await findOrCreateLedgerAccount(
              tx,
              companyId,
              "Accrued Rent Payable",
              "Liability",
              "ACCR-RENT-PAY"
            );
            const desc = `Prepaid rent recognized - ${companyId} - ${String(alloc.forMonth).padStart(2, "0")}/${alloc.forYear}`;
            await postAccrualPassTx(tx, {
              companyId,
              module: mod,
              pass: "prepaid-recognition",
              voucherDate: prepaidRecognitionVoucherDate(alloc, mod, paymentDate),
              description: desc,
              currency,
              lines: [
                { ledgerAccountId: expenseId, debit: expected, narration: desc },
                { ledgerAccountId: prepaidId, credit: actualPrepaid, narration: desc },
                { ledgerAccountId: payableId, credit: remainingPayable, narration: desc },
              ],
              ledgerRowIds: [ledgerRowId],
              kitweContractId: recognitionContractId(),
              options: { trigger: "route" },
            });
            wasAccrued = true;
          }
          if (!wasAccrued) {
            // Do not silently treat deleted accruals, historical holds, or
            // previously paid prepaid/advance months as new rent. They need
            // existing-voucher review or normal scheduled recognition FIRST.
            const lr = evidence[0];
            function checkAdvanceEligibility() {
              const review =
                isRentRecognitionHeld(lr.notes) ||
                lr.accrual_voucher_id !== null ||
                lr.used_prepaid_account ||
                lr.used_advance_account ||
                toMoney(lr.paid_amount).gt("0.005") ||
                toMoney(lr.expected_amount).lt(chunk);
              if (review) {
                const error: RentalPostingError = new Error(
                  "RENTAL_MONTH_RECOGNITION_REQUIRES_REVIEW: cannot settle or re-accrue this existing month until its posted voucher is reconciled"
                );
                error.status = 409;
                throw error;
              }
            }
            checkAdvanceEligibility();
            advanceExpectedAmt = advanceExpectedAmt.plus(toMoney(lr.expected_amount));
          }
        };
        await verifyEvidence();
      }
      const applyAccrual = () => {
        if (wasAccrued) {
          accrualAmt = accrualAmt.plus(chunk);
          if (alloc.ledgerRowId) {
            accrualLedgerIds.push(alloc.ledgerRowId);
            bookedPayable?.allocations.push({ ledgerRowId: alloc.ledgerRowId, amount: chunk.toFixed(2) });
          }
        } else {
          advanceAmt = advanceAmt.plus(chunk);
          if (alloc.ledgerRowId) advanceLedgerIds.push(alloc.ledgerRowId);
        }
      };
      applyAccrual();
    }

    return await postShopRentPaymentGroup(
      { totalAmountStr, paymentDate, groupId, line, cashAccountId, narration, companyId, post, shopExpenseAccountName },
      accrualAmt,
      advanceAmt,
      prepaidAmt,
      tx,
      advanceExpectedAmt,
      advanceLedgerIds,
      prepaidLedgerIds,
      accrualLedgerIds,
      bookedPayable
    );
  } else {
    return await postRentIncomeReceiptGroup(
      {
        companyId,
        incomeAccountName,
        mod,
        paymentDate,
        groupId,
        post,
        narration,
        line,
        cashAccountId,
        totalAmountStr,
        allocs,
      },
      tx
    );
  }
}
