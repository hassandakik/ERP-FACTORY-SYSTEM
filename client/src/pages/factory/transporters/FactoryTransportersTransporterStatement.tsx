// Extracted from ./FactoryTransporters.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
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
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { API, ChargeDialog, PaymentDialog, fmtUsd, type TransporterDetail } from "./FactoryTransportersPaymentDialog";
import { TransporterStatementSummary } from "./TransporterStatementSummary";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { transporterStatementColumns } from "./transporterStatementColumns";

// ─────────────────────────────────────────────────────────────
// STATEMENT VIEW (detail page)
// ─────────────────────────────────────────────────────────────
export function TransporterStatement({ transporterId, onBack }: { transporterId: number; onBack: () => void }) {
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
      toast({ title: "Entry deleted" });
      void queryClient.invalidateQueries({ queryKey: [API] });
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(API, selectedCompany?.id, transporterId) });
    },
    onError: (e: ClientErrorLike) => toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  const handlePrint = useReactToPrint({ contentRef: printRef });
  const transactions = useMemo(() => data?.transactions ?? [], [data]);
  const statementRules = useToolbarColumnRules(
    transactions,
    transporterStatementColumns,
    `transporter-statement:${selectedCompany?.id ?? "none"}:${transporterId}`,
    "transporter-statement",
    "Transporter statement"
  );
  // Rows a rule hides stay in the printed statement, which keeps the whole statement and its totals.
  const shownIds = useMemo(
    () => new Set(statementRules.filteredRows.map((tx) => tx.id)),
    [statementRules.filteredRows]
  );
  if (isLoading) return <LoadingState title="Loading statement…" />;
  if (isError && !data) return <ErrorState onAction={() => void refetch()} actionLabel="Try again" />;
  if (!data) return <div className="p-8 text-center text-muted-foreground">Transporter not found.</div>;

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
            <h2 className="text-lg font-bold">Transporter Statement — {data.name}</h2>
            {data.phone && <p className="text-sm">{data.phone}</p>}
          </div>
          <div className="min-w-0 overflow-x-auto" role="region" aria-label="Transporter transactions" tabIndex={0}>
            {data.transactions.length === 0 ? (
              <EmptyState title="No transactions yet. Record a charge to get started." className="border-0" />
            ) : (
              <MobileCardsTable className="w-full text-sm">
                <thead className="sticky top-0 z-30 bg-muted">
                  <tr className="border-b text-start text-muted-foreground">
                    <th scope="col" className="px-3 py-2 font-medium">
                      Date
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Type
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Description
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      Charge
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      Payment
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      Balance
                    </th>
                    <th scope="col" className="px-3 py-2 print:hidden">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {statementRules.noMatches && (
                    <tr className="print:hidden">
                      <td colSpan={7} className="p-6 text-center text-muted-foreground">
                        No transactions match the column filters.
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
                          {tx.txType === "charge" ? "Charge" : "Payment"}
                        </Badge>
                      </td>
                      <td data-mobile-cell="wide" className="px-3 py-2 text-muted-foreground [overflow-wrap:anywhere]">
                        {tx.description || "—"}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        {tx.txType === "charge" ? <span>{fmtUsd(Number(tx.amount))}</span> : "—"}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        {tx.txType === "payment" ? (
                          <span className="text-success-soft-foreground">{fmtUsd(Number(tx.amount))}</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td
                        className={`px-3 py-2 text-end tabular-nums font-medium ${tx.runningBalance > 0 ? "text-destructive-soft-foreground" : tx.runningBalance < 0 ? "text-success-soft-foreground" : ""}`}
                      >
                        {fmtUsd(tx.runningBalance)}
                      </td>
                      <td data-mobile-cell="actions" className="px-3 py-2 print:hidden">
                        {recordChanges.allowed && (
                          <Button
                            aria-label="Delete"
                            variant="ghost"
                            size="icon"
                            className="min-h-11 min-w-11"
                            onClick={() =>
                              wrapAdminAction(
                                () => setPendingDelete(() => () => deleteTx.mutate(tx.id)),
                                "Delete Transaction"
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
                    <td className="px-3 py-2 text-end tabular-nums">{fmtUsd(data.totalCharged)}</td>
                    <td className="px-3 py-2 text-end tabular-nums text-success-soft-foreground">
                      {fmtUsd(data.totalPaid)}
                    </td>
                    <td
                      className={`px-3 py-2 text-end tabular-nums ${data.outstanding > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
                    >
                      {fmtUsd(data.outstanding)}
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
      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirm={() => {
          pendingDelete?.();
          setPendingDelete(null);
        }}
        title="ARE YOU SURE YOU WANT TO DELETE THIS?"
        description="This action cannot be undone."
        confirmText="Delete"
        tone="destructive"
      />
      {AdminDialog}
    </div>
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
        <Button aria-label="Back" variant="ghost" size="icon" onClick={onBack} data-testid="button-back-transporters">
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
              Record Payment
            </Button>
            <Button
              size="sm"
              className="min-h-11"
              onClick={() => setChargeOpen(true)}
              data-testid="button-record-charge"
            >
              <Plus className="h-4 w-4 me-1" /> Record Charge
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
