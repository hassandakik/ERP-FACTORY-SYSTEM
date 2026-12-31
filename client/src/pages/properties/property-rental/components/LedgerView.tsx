import { rentalPeriodRange } from "../rentalPeriodRange";
import { monthShortName, formatDate } from "@/lib/format/dates";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CalendarDays, Wrench } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import type { FormerRentalStatement } from "@shared/formerRentalStatement";
import type { Contract, LedgerRow, Payment } from "../types";
import { billingDayLabel } from "../utils";
import { useRentalDisplayMoney } from "../rentalDisplayCurrency";
import { useLedgerViewState } from "./useLedgerViewState";
import { LedgerViewSection } from "./LedgerViewSection";
import { RentalPaymentTableHead, RentalPaymentTotals } from "./RentalPaymentTableParts";
import { RentalPaymentAmountCell } from "./RentalPaymentAmountCell";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog } from "@/i18n/catalog/properties";
import { propertyRentalText } from "@/i18n/catalog/property-rental";

export // ──────────────────────────────────────────────────────────
// LEDGER VIEW / STATEMENT
// ──────────────────────────────────────────────────────────
function LedgerView(props: {
  ledger: LedgerRow[];
  postedPayments: Payment[];
  scheduledPayments: Payment[];
  guaranteePayments: Payment[];
  contract: Contract;
  unitId: number;
  onNoteUpdated?: () => void;
  readOnly?: boolean;
  formerStatement?: FormerRentalStatement;
}) {
  const { t, tNode } = useModuleTranslation(propertiesCatalog);
  const {
    apiBase,
    balance,
    contract,
    draftNote,
    exportingExcel,
    fixAllocation,
    guaranteePayments,
    handleExcel,
    handlePrint,
    isAdmin,
    ledger,
    ledgerCards,
    noteChanged,
    paymentCards,
    postedPayments,
    readOnly,
    reverseAccrual,
    saveNote,
    scheduledCards,
    scheduledPayments,
    setDraftNote,
    totalExpected,
    totalPaid,
  } = useLedgerViewState(props);
  const fmtMoneyCurrency = useRentalDisplayMoney();
  const renderCalendarDays = () => (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm flex-1 min-w-0">
        <div className="bg-muted/40 rounded-sm p-2">
          <div className="text-xs text-muted-foreground">{t("properties.tenant")}</div>
          <div className="font-semibold truncate">{contract.tenantName}</div>
        </div>
        <div className="bg-muted/40 rounded-sm p-2">
          <div className="text-xs text-muted-foreground">{t("properties.monthlyRent")}</div>
          <div className="font-semibold">{fmtMoneyCurrency(contract.rentalAmount, contract.currency)}</div>
        </div>
        <div className="bg-muted/40 rounded-sm p-2">
          <div className="text-xs text-muted-foreground">{t("properties.billingDay")}</div>
          <div className="font-semibold flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            {billingDayLabel(contract.startDate) ?? "—"}
          </div>
        </div>
        <div className="bg-muted/40 rounded-sm p-2">
          <div className="text-xs text-muted-foreground">{t("properties.balance")}</div>
          <div
            className={`font-bold ${balance > 0 ? "text-destructive-soft-foreground" : balance < 0 ? "text-success-soft-foreground" : ""}`}
          >
            {balance < 0
              ? `${fmtMoneyCurrency(Math.abs(balance), contract.currency)} CR`
              : fmtMoneyCurrency(balance, contract.currency)}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {isAdmin && !readOnly && <ReAllocatePaymentsButton fixAllocation={fixAllocation} />}
        <ExportButton
          kind="excel"
          size="sm"
          busy={exportingExcel}
          onClick={voidAsync(handleExcel)}
          data-testid="button-export-excel"
        />
        <ExportButton kind="print" size="sm" onClick={handlePrint} data-testid="button-print-statement" />
      </div>
    </div>
  );
  return (
    <div className="space-y-3 pt-3">
      {renderCalendarDays()}
      {!props.formerStatement && contract.nextPaymentDueDate !== undefined && (
        <div
          className="flex flex-wrap gap-x-8 gap-y-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
          data-testid="rental-payment-coverage"
        >
          <div>
            <div className="text-xs text-muted-foreground">{propertyRentalText("property-rental.paidThrough")}</div>
            <div className="font-semibold text-success-soft-foreground">
              {contract.paidThrough ? formatDate(contract.paidThrough) : "—"}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">{propertyRentalText("property-rental.nextPaymentDue")}</div>
            <div className="font-semibold">
              {contract.nextPaymentDueDate ? formatDate(contract.nextPaymentDueDate) : "—"}
            </div>
          </div>
        </div>
      )}
      <LedgerViewSection
        apiBase={apiBase}
        balance={balance}
        contract={contract}
        isAdmin={isAdmin}
        ledger={ledger}
        ledgerCards={ledgerCards}
        readOnly={readOnly}
        reverseAccrual={reverseAccrual}
        totalExpected={totalExpected}
        totalPaid={totalPaid}
        historical={!!props.formerStatement}
      />
      {/* FIX #7: separate posted payment history from scheduled payments */}
      {postedPayments.length > 0 && (
        <details className="bg-muted/30 rounded-md p-2" open>
          <summary className="text-sm font-semibold cursor-pointer" data-testid="summary-rent-payment-history">
            {tNode("properties.rentPaymentHistory", { count: postedPayments.length })}
          </summary>
          <MobileCardsTable
            data-mobile-card-density="compact"
            className="w-full text-xs mt-2"
            {...paymentCards.tableProps}
          >
            <RentalPaymentTableHead dateLabel={t("properties.date")} />
            <tbody>
              {postedPayments.map((p) => (
                <tr key={p.id} className="border-t" data-testid={`row-rent-payment-${p.id}`}>
                  <td className="px-2 py-1">{formatDate(p.paymentDate)}</td>
                  <td className="px-2 py-1">
                    {monthShortName(p.forMonth)} {p.forYear}
                    {rentalPeriodRange(p) && (
                      <div className="text-xs text-muted-foreground">{rentalPeriodRange(p)}</div>
                    )}
                  </td>
                  <RentalPaymentAmountCell payment={p} />
                  <td className="px-2 py-1 text-muted-foreground" data-mobile-cell={p.notes ? undefined : "hidden"}>
                    {p.notes || ""}
                  </td>
                </tr>
              ))}
            </tbody>
            <RentalPaymentTotals payments={postedPayments} />
          </MobileCardsTable>
        </details>
      )}
      {scheduledPayments.length > 0 && (
        <details className="rounded-md border border-warning-soft-border bg-amber-50/50 dark:bg-amber-950/20 p-2" open>
          <summary
            className="text-sm font-semibold cursor-pointer text-warning-soft-foreground"
            data-testid="summary-scheduled-payments"
          >
            {tNode("properties.scheduledPayments", { count: scheduledPayments.length })}
          </summary>
          <p className="text-xs text-muted-foreground mt-1 mb-2">
            {props.formerStatement ? (
              propertyRentalText("property-rental.historicalScheduledExcluded")
            ) : (
              <>{tNode("properties.thesePayments", { strong: <strong>{t("properties.notYetPosted")}</strong> })}</>
            )}
          </p>
          <MobileCardsTable
            data-mobile-card-density="compact"
            className="w-full text-xs"
            {...scheduledCards.tableProps}
          >
            <RentalPaymentTableHead dateLabel={t("properties.dueDate")} />
            <tbody>
              {scheduledPayments.map((p) => (
                <tr
                  key={p.id}
                  className="border-t border-warning-soft-border"
                  data-testid={`row-scheduled-payment-${p.id}`}
                >
                  <td className="px-2 py-1">{formatDate(p.paymentDate)}</td>
                  <td className="px-2 py-1">
                    {monthShortName(p.forMonth)} {p.forYear}
                    {rentalPeriodRange(p) && (
                      <div className="text-xs text-muted-foreground">{rentalPeriodRange(p)}</div>
                    )}
                  </td>
                  <RentalPaymentAmountCell payment={p} emphasized />
                  <td className="px-2 py-1 text-muted-foreground" data-mobile-cell={p.notes ? undefined : "hidden"}>
                    {p.notes || ""}
                  </td>
                </tr>
              ))}
            </tbody>
            <RentalPaymentTotals payments={scheduledPayments} />
          </MobileCardsTable>
        </details>
      )}

      {guaranteePayments.length > 0 && (
        <details
          className="rounded-md border border-purple-200 dark:border-purple-900 bg-purple-50/50 dark:bg-purple-950/20 p-2"
          open
        >
          <summary
            className="text-sm font-semibold cursor-pointer text-purple-800 dark:text-purple-300"
            data-testid="summary-guarantee-activity"
          >
            {tNode("properties.guaranteeDeposit", { count: guaranteePayments.length })}
          </summary>
          <p className="text-xs text-muted-foreground mt-1 mb-2">
            {tNode("properties.theseEntriesReflect", { strong: <strong>{t("properties.not")}</strong> })}
          </p>
          <MobileCardsTable data-mobile-card-density="compact" className="w-full text-xs">
            <RentalPaymentTableHead dateLabel={t("properties.date")} />
            <tbody>
              {guaranteePayments.map((p) => (
                <tr
                  key={p.id}
                  className="border-t border-purple-100 dark:border-purple-900"
                  data-testid={`row-guarantee-payment-${p.id}`}
                >
                  <td className="px-2 py-1">{formatDate(p.paymentDate)}</td>
                  <td className="px-2 py-1">
                    {monthShortName(p.forMonth)} {p.forYear}
                    {rentalPeriodRange(p) && (
                      <div className="text-xs text-muted-foreground">{rentalPeriodRange(p)}</div>
                    )}
                  </td>
                  <RentalPaymentAmountCell payment={p} emphasized />
                  <td className="px-2 py-1 text-muted-foreground" data-mobile-cell={p.notes ? undefined : "hidden"}>
                    {p.notes || ""}
                  </td>
                </tr>
              ))}
            </tbody>
            <RentalPaymentTotals payments={guaranteePayments} />
          </MobileCardsTable>
        </details>
      )}

      {/* ── Statement note ── */}
      {!readOnly && (
        <div className="border rounded-md p-3 space-y-2">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            {t("properties.statementNote")}
          </div>
          <Textarea
            placeholder={t("properties.addNoteAppearPrinted")}
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            rows={3}
            className="text-sm resize-none"
            data-testid="textarea-statement-note"
          />
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => saveNote.mutate()}
              disabled={!noteChanged || saveNote.isPending}
              data-testid="button-save-statement-note"
            >
              {saveNote.isPending ? t("properties.saving") : t("properties.saveNote")}
            </Button>
          </div>
        </div>
      )}
      {readOnly && draftNote.trim() && (
        <div className="border rounded-md p-3 space-y-1">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            {t("properties.statementNote")}
          </div>
          <p className="text-sm whitespace-pre-wrap">{draftNote.trim()}</p>
        </div>
      )}
    </div>
  );
}

function ReAllocatePaymentsButton({
  fixAllocation,
}: {
  fixAllocation: ReturnType<typeof useLedgerViewState>["fixAllocation"];
}) {
  const { t } = useModuleTranslation(propertiesCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => fixAllocation.mutate()}
      disabled={fixAllocation.isPending}
      data-testid="button-fix-allocation"
      title={t("properties.reAllocatePayments")}
    >
      <Wrench className="h-4 w-4 me-1" />
      {fixAllocation.isPending ? t("properties.fixing") : t("properties.fixAllocation")}
    </Button>
  );
}
