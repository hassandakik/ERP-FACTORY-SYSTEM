import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { sql, eq, and, isNull } from "drizzle-orm";
import { ledgerAccounts, bankAccounts } from "@shared/schema";
import { respondToSpInventoryIntegrityError } from "../../../services/sp/spInventoryIntegrity";
import { requireSpCompany, getSpAccount } from "../spHelpers";
import { toMoney } from "../../../lib/money";
import { type FactoryVoucherLine } from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { PostingValidationError } from "../../../services/accounting/centralPostingEngine";
import { resultRows, firstRow } from "../../../lib/queryResult";
import { SP_CONTAINER_INVOICE_CHARGE_TYPE } from "@shared/spContainerInvoiceCharges";
import { validateRequest } from "../../../lib/validateRequest";
import { createSpOffloadInput } from "../request-schemas/spOffloadRequestSchemas";
import { readSpOffloadRequest } from "./readSpOffloadRequest";
import { lockSpOffloadContainer, SpOffloadRouteError } from "./lockSpOffloadContainer";
import { postSpOffloadJournals } from "./postSpOffloadJournals";
import { recordSpOffload } from "./recordSpOffload";

// ── Parent Company Agents + Offload ──────────────────────────────────────────

export function registerSpOffloadRoutes(app: Express) {
  app.get("/api/sp/parent-agents", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const parentRows = await db.execute(sql`SELECT parent_company_id FROM companies WHERE id = ${companyId} LIMIT 1`);
      const parentRow = firstRow(parentRows);
      const parentId = parentRow?.parent_company_id ?? 1;

      const agents = await db.execute(sql`
        SELECT aa.id, aa.account_name, aa.account_id,
               la.id AS ledger_account_id, la.name AS ledger_name, la.account_type
        FROM agent_accounts aa
        JOIN ledger_accounts la ON aa.account_id = ('ledger-' || la.id::text)
          AND la.company_id = aa.company_id
        WHERE aa.company_id = ${parentId}
          AND aa.account_type = 'ledger'
          AND la.deleted_at IS NULL
        ORDER BY aa.account_name
      `);

      res.json(resultRows(agents));
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // ── Offload ───────────────────────────────────────────────────────────────

  app.post(
    "/api/sp/offload",
    requireAuth,
    validateRequest(createSpOffloadInput),
    async (req: Request, res: Response) => {
      try {
        const spOffloadRequestResult = await readSpOffloadRequest(req, res);
        if (spOffloadRequestResult.done) return spOffloadRequestResult.value;
        const {
          companyId,
          offloadDate,
          offloadLocation,
          parsedContainerId,
          otwAcct,
          otwClrAcct,
          prepaidAcct,
          stockAcct,
          costClrAcct,
          requestedCharges,
        } = spOffloadRequestResult;

        const result = await db.transaction(async (tx) => {
          const spOffloadContainerResult = await lockSpOffloadContainer(
            { parsedContainerId, companyId, requestedCharges },
            tx
          );
          const { container, containerLines, charges } = spOffloadContainerResult;

          const spOffloadJournalsResult = await postSpOffloadJournals(
            { container, containerLines, charges, companyId, offloadDate, otwClrAcct, otwAcct },
            tx
          );
          const {
            discountFactor,
            totalQty,
            totalBaseCost,
            chargeAmount,
            totalLandedCost,
            landedPerUnit,
            totalFinalCost,
            spSource,
            voucherA,
          } = spOffloadJournalsResult;

          // The stock voucher: Cr base supplier cost and each charge (cents); Dr
          // stock for exactly their sum.
          const stockCredits: FactoryVoucherLine[] = [
            {
              ledgerAccountId: costClrAcct.id,
              credit: totalBaseCost.toDecimalPlaces(2),
              narration: `Base supplier item cost — container #${container.id}`,
            },
          ];
          for (const charge of charges) {
            const chargeAmt = chargeAmount(charge).toDecimalPlaces(2);
            if (chargeAmt.lessThanOrEqualTo(0)) continue;
            const chargeLabel = charge.description || "charge";

            if (charge.chargeType === "prepaid_used" && charge.prepaidChargeId) {
              // Scope the lock itself, not just the pre-handler guard. This keeps the
              // transactional ownership boundary correct even if the route is reused.
              const prepaidRows = await tx.execute(
                sql`SELECT amount_paid_usd, amount_used_usd FROM sp_prepaid_charges WHERE id = ${parseInt(charge.prepaidChargeId)} AND company_id = ${companyId} FOR UPDATE`
              );
              const prepaidRow = firstRow(prepaidRows);
              verifyPrepaidBalance(prepaidRow, charge.prepaidChargeId, chargeAmt);
              const applyPrepayment = () => {
                if (prepaidAcct) {
                  stockCredits.push({
                    ledgerAccountId: prepaidAcct.id,
                    credit: chargeAmt,
                    narration: `Prepaid used — ${chargeLabel} for container #${container.id}`,
                  });
                }
              };
              applyPrepayment();
              await tx.execute(
                sql`UPDATE sp_prepaid_charges SET amount_used_usd = amount_used_usd + ${chargeAmt.toFixed(2)} WHERE id = ${parseInt(charge.prepaidChargeId)} AND company_id = ${companyId}`
              );
              continue;
            }
            if (charge.chargeType === "paid_now" && charge.creditBankAccountId) {
              const [bankRow] = await tx
                .select()
                .from(bankAccounts)
                .where(
                  and(eq(bankAccounts.id, parseInt(charge.creditBankAccountId)), eq(bankAccounts.companyId, companyId))
                );
              const verifyBank = () => {
                if (!bankRow) throw new Error(`Bank account #${charge.creditBankAccountId} not found for this company`);
              };
              verifyBank();
              stockCredits.push({
                bankAccountId: parseInt(charge.creditBankAccountId),
                credit: chargeAmt,
                narration: `Cash paid at offload — ${chargeLabel}`,
              });
              continue;
            }
            if (charge.chargeType === "unpaid_payable" && charge.creditLedgerAccountId) {
              const [ledgerRow] = await tx
                .select()
                .from(ledgerAccounts)
                .where(
                  and(
                    eq(ledgerAccounts.id, parseInt(charge.creditLedgerAccountId)),
                    eq(ledgerAccounts.companyId, companyId),
                    isNull(ledgerAccounts.deletedAt)
                  )
                );
              const verifyLedger = () => {
                if (!ledgerRow)
                  throw new Error(`Ledger account #${charge.creditLedgerAccountId} not found for this company`);
              };
              verifyLedger();
              stockCredits.push({
                ledgerAccountId: parseInt(charge.creditLedgerAccountId),
                credit: chargeAmt,
                narration: `Payable — ${chargeLabel}`,
              });
              continue;
            }
            const applyCharge = async () => {
              if (charge.chargeType === "other" && charge.creditLedgerAccountId) {
                const [otherRow] = await tx
                  .select()
                  .from(ledgerAccounts)
                  .where(
                    and(
                      eq(ledgerAccounts.id, parseInt(charge.creditLedgerAccountId)),
                      eq(ledgerAccounts.companyId, companyId),
                      isNull(ledgerAccounts.deletedAt)
                    )
                  );
                if (!otherRow)
                  throw new Error(`Ledger account #${charge.creditLedgerAccountId} not found for this company`);
                stockCredits.push({
                  ledgerAccountId: parseInt(charge.creditLedgerAccountId),
                  credit: chargeAmt,
                  narration: `Other charge — ${chargeLabel}`,
                });
              } else if (charge.chargeType === "parent_agent") {
                const prepaidExpAcct = await getSpAccount(companyId, "sp_prepaid_expenses");
                if (!prepaidExpAcct)
                  throw new Error("Prepaid Expenses account (SP-PREEXP) not found. Run SP setup or contact admin.");
                stockCredits.push({
                  ledgerAccountId: prepaidExpAcct.id,
                  credit: chargeAmt,
                  narration: `Agent charge via HADI L'SHI — ${charge.description || ""}`,
                });
              } else if (charge.chargeType === SP_CONTAINER_INVOICE_CHARGE_TYPE) {
                stockCredits.push({
                  ledgerAccountId: costClrAcct.id,
                  credit: chargeAmt,
                  narration: `${invoiceChargeLabel(charge.description)} — container #${container.id}`,
                });
              } else {
                stockCredits.push({
                  ledgerAccountId: costClrAcct.id,
                  credit: chargeAmt,
                  narration: `Supplier freight/other — ${chargeLabel}`,
                });
              }
            };
            await applyCharge();
          }
          return await recordSpOffload(
            {
              companyId,
              offloadDate,
              stockAcct,
              offloadLocation,
              container,
              charges,
              containerLines,
              spSource,
              totalQty,
              totalBaseCost,
              totalLandedCost,
              totalFinalCost,
              voucherA,
              chargeAmount,
              discountFactor,
              landedPerUnit,
            },
            stockCredits,
            tx
          );
        });

        res.json(result);
      } catch (error: unknown) {
        if (error instanceof SpOffloadRouteError) {
          return res.status(error.status).json({ code: error.code, message: error.message });
        }
        if (respondToSpInventoryIntegrityError(res, error)) return;
        if (error instanceof PostingValidationError) {
          return res.status(400).json({ code: error.code, message: error.message });
        }
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function verifyPrepaidBalance(
  prepaidRow: Record<string, unknown> | null | undefined,
  chargeId: string,
  chargeAmt: ReturnType<typeof toMoney>
) {
  if (!prepaidRow) throw new Error(`Prepaid charge #${chargeId} not found for this company`);
  const alreadyUsed = toMoney(String(prepaidRow.amount_used_usd ?? "0"));
  const totalPaid = toMoney(String(prepaidRow.amount_paid_usd ?? "0"));
  const remaining = totalPaid.minus(alreadyUsed);
  if (chargeAmt.greaterThan(remaining.plus("0.0001"))) {
    throw new Error(
      `Prepaid charge #${chargeId} has only ${remaining.toFixed(4)} remaining (paid ${totalPaid}, used ${alreadyUsed}), cannot use ${chargeAmt}`
    );
  }
}

function invoiceChargeLabel(description: string | null | undefined) {
  return description || "Container invoice charge";
}
