// Extracted from ./FactoryTransporters.tsx to keep that module under the source-size cap.
import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { useMemo, useRef, useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useReactToPrint } from "react-to-print";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { API, ChargeDialog, PaymentDialog, type TransporterDetail } from "./FactoryTransportersPaymentDialog";
import { TransporterStatementSummary } from "./TransporterStatementSummary";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { transporterStatementColumns } from "./transporterStatementColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

// ─────────────────────────────────────────────────────────────
// STATEMENT VIEW (detail page)
// ─────────────────────────────────────────────────────────────
export function TransporterStatement({ transporterId, onBack }: { transporterId: number; onBack: () => void }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { toast } = useToast();
  const [chargeOpen, setChargeOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<(() => void) | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  // Charges and payments post to an existing transporter's ledger; read-only roles view and print only.
  const recordChanges = useExistingRecordChangeAccess();
  const { data, isLoading, isError, refetch } = useQuery<TransporterDetail>({
    queryKey: companyQueryKey(API, selectedCompany?.id, transporterId),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => (await apiRequest("GET", `${API}/${transporterId}`)).json(),
  });

  const deleteTx = useMutation({
    mutationFn: async (txId: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("DELETE", `${API}/${transporterId}/transactions/${txId}`);
    },
    onSuccess: () => {
      toast({ title: t("factory-loading.entryDeleted") });
      void queryClient.invalidateQueries({ queryKey: [API] });
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(API, selectedCompany?.id, transporterId) });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.deleteFailed") }),
  });

  const handlePrint = useReactToPrint({ contentRef: printRef });
  const transactions = useMemo(() => data?.transactions ?? [], [data]);
  const statementRules = useToolbarColumnRules(
    transactions,
    transporterStatementColumns,
    `transporter-statement:${selectedCompany?.id ?? "none"}:${transporterId}`,
    "transporter-statement",
    t("factory-loading.transporterStatement")
  );
  // Rows a rule hides stay in the printed statement, which keeps the whole statement and its totals.
  const shownIds = useMemo(
    () => new Set(statementRules.filteredRows.map((tx) => tx.id)),
    [statementRules.filteredRows]
  );
  if (isLoading) return <LoadingState title={t("factory-loading.loadingStatement")} />;
  if (isError && !data)
    return <ErrorState onAction={() => void refetch()} actionLabel={t("factory-loading.tryAgain")} />;
  if (!data)
    return <div className="p-8 text-center text-muted-foreground">{t("factory-loading.transporterNotFound")}</div>;

  return (
    <div className="min-w-0 space-y-4">
      {/* Header */}
      {renderBack({ onBack, data, handlePrint, recordChanges, setPaymentOpen, setChargeOpen })}

      <TransporterStatementSummary data={data} />

      {/* Statement table */}
      <Card>
        {statementRules.controls && <div className="px-4 pt-4 print:hidden">{statementRules.controls}</div>}
        <div ref={printRef} className="min-w-0 p-2 sm:p-4">
          <div className="hidden print:block mb-4">
            <h2 className="text-lg font-bold">{tNode("factory-loading.transporterStatement2", { name: data.name })}</h2>
            {data.phone && <p className="text-sm">{data.phone}</p>}
          </div>
          <div
            className="min-w-0 overflow-x-auto"
            role="region"
            aria-label={t("factory-loading.transporterTransactions")}
            tabIndex={0}
          >
            {data.transactions.length === 0 ? (
              <EmptyState title={t("factory-loading.noTransactionsYetRecord")} className="border-0" />
            ) : (
              <MobileCardsTable className="w-full text-sm">
                <DateSection />
                <tbody>
                  {statementRules.noMatches && (
                    <tr className="print:hidden">
                      <td colSpan={7} className="p-6 text-center text-muted-foreground">
                        {t("factory-loading.noTransactionsMatchThe")}
                      </td>
                    </tr>
                  )}
                  {data.transactions.map((tx) => (
                    <tr
                      key={tx.id}
                      className={`border-b hover:bg-muted/30 ${shownIds.has(tx.id) ? "" : "hidden print:table-row"}`}
                      data-testid={`row-transporter-tx-${tx.id}`}
                    >
                      <td className="px-3 py-2 tabular-nums">{tx.txDate}</td>
                      <td className="px-3 py-2">
                        <Badge variant={tx.txType === "charge" ? "destructive" : "secondary"}>
                          {tx.txType === "charge" ? t("factory-loading.charge") : t("factory-loading.payment")}
                        </Badge>
                      </td>
                      <td data-mobile-cell="wide" className="px-3 py-2 text-muted-foreground [overflow-wrap:anywhere]">
                        {tx.description || "—"}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        {tx.txType === "charge" ? <span>{formatUsdOrZero(Number(tx.amount))}</span> : "—"}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        {tx.txType === "payment" ? (
                          <span className="text-success-soft-foreground">{formatUsdOrZero(Number(tx.amount))}</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td
                        className={`px-3 py-2 text-end tabular-nums font-medium ${tx.runningBalance > 0 ? "text-destructive-soft-foreground" : tx.runningBalance < 0 ? "text-success-soft-foreground" : ""}`}
                      >
                        {formatUsdOrZero(tx.runningBalance)}
                      </td>
                      <td data-mobile-cell="actions" className="px-3 py-2 print:hidden">
                        {recordChanges.allowed && (
                          <Button
                            aria-label={t("factory-loading.delete")}
                            variant="ghost"
                            size="icon"
                            className="min-h-11 min-w-11"
                            onClick={() =>
                              wrapAdminAction(
                                () => setPendingDelete(() => () => deleteTx.mutate(tx.id)),
                                t("factory-loading.deleteTransaction")
                              )
                            }
                            disabled={deleteTx.isPending}
                            data-testid={`button-delete-tx-${tx.id}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="sticky bottom-0 z-20 bg-background">
                  <tr className="border-t font-semibold bg-muted/20">
                    <td className="px-3 py-2" colSpan={3}>
                      TOTALS
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums">{formatUsdOrZero(data.totalCharged)}</td>
                    <td className="px-3 py-2 text-end tabular-nums text-success-soft-foreground">
                      {formatUsdOrZero(data.totalPaid)}
                    </td>
                    <td
                      className={`px-3 py-2 text-end tabular-nums ${data.outstanding > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
                    >
                      {formatUsdOrZero(data.outstanding)}
                    </td>
                    <td className="print:hidden" />
                  </tr>
                </tfoot>
              </MobileCardsTable>
            )}
          </div>
        </div>
      </Card>

      <ChargeDialog transporterId={transporterId} open={chargeOpen} onClose={() => setChargeOpen(false)} />
      <PaymentDialog transporterId={transporterId} open={paymentOpen} onClose={() => setPaymentOpen(false)} />
      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirm={() => {
          pendingDelete?.();
          setPendingDelete(null);
        }}
      />
      {AdminDialog}
    </div>
  );
}

function DateSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted">
      <tr className="border-b text-start text-muted-foreground">
        <th scope="col" className="px-3 py-2 font-medium">
          {t("factory-loading.date")}
        </th>
        <th scope="col" className="px-3 py-2 font-medium">
          {t("factory-loading.type")}
        </th>
        <th scope="col" className="px-3 py-2 font-medium">
          {t("factory-loading.description")}
        </th>
        <th scope="col" className="px-3 py-2 text-end font-medium">
          {t("factory-loading.charge")}
        </th>
        <th scope="col" className="px-3 py-2 text-end font-medium">
          {t("factory-loading.payment")}
        </th>
        <th scope="col" className="px-3 py-2 text-end font-medium">
          {t("factory-loading.balance")}
        </th>
        <th scope="col" className="px-3 py-2 print:hidden">
          <span className="sr-only">{t("factory-loading.actions")}</span>
        </th>
      </tr>
    </thead>
  );
}

function renderBack({
  onBack,
  data,
  handlePrint,
  recordChanges,
  setPaymentOpen,
  setChargeOpen,
}: {
  onBack: () => void;
  data: TransporterDetail;
  handlePrint: import("react-to-print").UseReactToPrintFn;
  recordChanges: import("@/hooks/useExistingRecordChangeAccess").ExistingRecordChangeAccess;
  setPaymentOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setChargeOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          aria-label={factoryLoadingText("factory-loading.back")}
          variant="ghost"
          size="icon"
          onClick={onBack}
          data-testid="button-back-transporters"
        >
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
        <div>
          <h2 className="break-words text-xl font-semibold [overflow-wrap:anywhere]">{data.name}</h2>
          {data.phone && <p className="text-sm text-muted-foreground">{data.phone}</p>}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ExportButton
          kind="print"
          variant="outline"
          size="sm"
          onClick={() => handlePrint()}
          data-testid="button-print-statement"
        />
        {recordChanges.allowed && (
          <>
            <Button
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setPaymentOpen(true)}
              data-testid="button-record-payment"
            >
              <FactoryLoadingMessage k="factory-loading.recordPayment" />
            </Button>
            <Button
              size="sm"
              className="min-h-11"
              onClick={() => setChargeOpen(true)}
              data-testid="button-record-charge"
            >
              <Plus className="h-4 w-4 me-1" /> <FactoryLoadingMessage k="factory-loading.recordCharge" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
