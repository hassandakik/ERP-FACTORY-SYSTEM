// Extracted from ./LedgerView.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RotateCcw } from "lucide-react";
import { MONTH_NAMES } from "../utils";
import { useRentalDisplayMoney } from "../rentalDisplayCurrency";
import { useLedgerViewState } from "./useLedgerViewState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function LedgerViewSection({
  apiBase,
  balance,
  contract,
  isAdmin,
  ledger,
  ledgerCards,
  readOnly,
  reverseAccrual,
  totalExpected,
  totalPaid,
  historical,
}: Pick<
  ReturnType<typeof useLedgerViewState>,
  | "apiBase"
  | "balance"
  | "contract"
  | "isAdmin"
  | "ledger"
  | "ledgerCards"
  | "readOnly"
  | "reverseAccrual"
  | "totalExpected"
  | "totalPaid"
> & { historical?: boolean }) {
  const fmtMoneyCurrency = useRentalDisplayMoney();
  return (
    <div className="border rounded-md overflow-hidden">
      <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm" {...ledgerCards.tableProps}>
        <thead className="bg-muted/50 text-xs uppercase">
          <tr>
            <th className="text-start px-3 py-2">Month</th>
            <th className="text-end px-3 py-2">Expected</th>
            <th className="text-end px-3 py-2">Paid</th>
            <th className="text-end px-3 py-2">Outstanding</th>
            <th className="text-start px-3 py-2">Notes</th>
          </tr>
        </thead>
        <tbody>
          {ledger.map((r) => {
            // FIX #7: prefer backend-calculated fields, fall back to frontend estimation.
            // Use allPostedPaid (no date filter) for the PAID column so future-dated posted
            // payments are not hidden by the asOf cutoff.
            const isDue = r.isDue !== undefined ? r.isDue : true;
            const paid =
              r.allPostedPaid ?? (r.effectivePaidAmount !== undefined ? r.effectivePaidAmount : Number(r.paidAmount));
            const expected = r.expectedAsOf !== undefined ? r.expectedAsOf : isDue ? Number(r.expectedAmount) : 0;
            const outstanding = Math.max(0, expected - paid);
            const credit = Math.max(0, paid - expected);
            const statusLabel = r.status;
            const showAsCreditRow = isCreditRow(isDue, paid);
            const renderRotateCcw = () => <span className="flex items-center gap-1.5 flex-wrap">
                    <span>
                      {MONTH_NAMES[r.month]} {r.year}
                    </span>
                    {!isDue && (
                      <span className="text-[11px] text-muted-foreground italic">{statusLabel ?? "not due"}</span>
                    )}
                    {renderCreditBadge(isDue, credit)}
                    {statusLabel === "SCHEDULED" && (
                      <Badge variant="warning" className="text-[11px]">
                        Scheduled
                      </Badge>
                    )}
                    {r.accrualVoucherId && (
                      <>
                        <Badge
                          variant="secondary"
                          className="text-[11px]"
                          data-testid={`badge-accrued-${r.year}-${r.month}`}
                        >
                          Accrued
                        </Badge>
                        {canEditPayment(isAdmin, readOnly, apiBase, paid) && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Reverse this accrual (posts Dr Accrued Rent Payable / Cr Rent Expense)"
                            onClick={(e) => {
                              e.stopPropagation();
                              reverseAccrual.mutate(r.id);
                            }}
                            disabled={reverseAccrual.isPending && reverseAccrual.variables === r.id}
                            data-testid={`button-reverse-accrual-${r.year}-${r.month}`}
                          >
                            <RotateCcw className="h-3 w-3" />
                          </Button>
                        )}
                      </>
                    )}
                  </span>;
            return (
              <tr key={r.id} className="border-t" data-testid={`row-ledger-${r.year}-${r.month}`}>
                <td className="px-3 py-1.5">
                  {renderRotateCcw()}
                </td>
                <td className="px-3 py-1.5 text-end tabular-nums text-muted-foreground">
                  {isDue ? fmtMoneyCurrency(expected, contract.currency) : "—"}
                </td>
                <td className="px-3 py-1.5 text-end tabular-nums">{fmtMoneyCurrency(paid, contract.currency)}</td>
                <td
                  className={`px-3 py-1.5 text-end tabular-nums font-semibold ${outstandingColor(outstanding, credit, showAsCreditRow)}`}
                >
                  {credit > 0.005 || showAsCreditRow
                    ? `${fmtMoneyCurrency(showAsCreditRow ? paid : credit, contract.currency)} CR`
                    : fmtMoneyCurrency(outstanding, contract.currency)}
                </td>
                <td
                  className="px-3 py-1.5 text-xs text-muted-foreground"
                  data-mobile-cell={r.notes ? undefined : "hidden"}
                >
                  {r.notes || ""}
                </td>
              </tr>
            );
          })}
          <RentalLedgerTotals {...{ totalExpected, totalPaid, balance, contract, historical }} />
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

function RentalLedgerTotals({
  totalExpected,
  totalPaid,
  balance,
  contract,
  historical,
}: Pick<ReturnType<typeof useLedgerViewState>, "totalExpected" | "totalPaid" | "balance" | "contract"> & { historical?: boolean }) {
  const fmtMoneyCurrency = useRentalDisplayMoney();
  return (
    <tr className="border-t-2 bg-muted/30 font-semibold">
      <td className="px-3 py-2">
        TOTALS <span className="font-normal text-[11px] text-muted-foreground">{historical ? "(contract ended)" : "(as of today)"}</span>
      </td>
      <td className="px-3 py-2 text-end tabular-nums">{fmtMoneyCurrency(totalExpected, contract.currency)}</td>
      <td className="px-3 py-2 text-end tabular-nums">{fmtMoneyCurrency(totalPaid, contract.currency)}</td>
      <td
        className={`px-3 py-2 text-end tabular-nums ${balance > 0 ? "text-destructive-soft-foreground" : balance < 0 ? "text-success-soft-foreground" : ""}`}
      >
        {balance < 0
          ? `${fmtMoneyCurrency(Math.abs(balance), contract.currency)} CR`
          : fmtMoneyCurrency(balance, contract.currency)}
      </td>
      <td data-mobile-cell="hidden"></td>
    </tr>
  );
}

function renderCreditBadge(isDue: boolean, credit: number) {
  return (
    isDue && credit > 0.005 && <span className="text-[11px] text-success-soft-foreground font-medium">+credit</span>
  );
}

function isCreditRow(isDue: boolean, paid: number) {
  return !isDue && paid > 0.005;
}

function outstandingColor(outstanding: number, credit: number, showAsCreditRow: boolean) {
  return outstanding > 0.005
    ? "text-destructive-soft-foreground"
    : credit > 0.005 || showAsCreditRow
      ? "text-success-soft-foreground"
      : "text-muted-foreground";
}

function canEditPayment(isAdmin: boolean, readOnly: boolean | undefined, apiBase: string, paid: number) {
  return isAdmin && !readOnly && apiBase.includes("/erp/") && paid < 0.005;
}
