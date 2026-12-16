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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useReactToPrint } from "react-to-print";
import { DeleteConfirmDialog } from "@/components/ConfirmationDialog";
import { API, ChargeDialog, PaymentDialog, fmtUsd, type TransporterDetail } from "./FactoryTransportersPaymentDialog";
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
    queryFn: () => fetch(`${API}/${transporterId}`, { credentials: "include" }).then((r) => r.json()),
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
    <div className="space-y-4">
      {/* Header */}
      {renderBack({ onBack, data, handlePrint, recordChanges, setPaymentOpen, setChargeOpen })}

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL CHARGED</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{fmtUsd(data.totalCharged)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL PAID</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${data.totalPaid > 0 ? "text-success-soft-foreground" : ""}`}>
              {fmtUsd(data.totalPaid)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs text-muted-foreground font-normal">OUTSTANDING</CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold ${data.outstanding > 0 ? "text-destructive-soft-foreground" : data.outstanding < 0 ? "text-success-soft-foreground" : ""}`}
            >
              {fmtUsd(data.outstanding)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">positive = you owe them</p>
          </CardContent>
        </Card>
      </div>

      {/* Statement table */}
      <Card>
        {statementRules.controls && <div className="px-4 pt-4 print:hidden">{statementRules.controls}</div>}
        <div ref={printRef} className="p-4">
          <div className="hidden print:block mb-4">
            <h2 className="text-lg font-bold">Transporter Statement — {data.name}</h2>
            {data.phone && <p className="text-sm">{data.phone}</p>}
          </div>
          <div className="table-responsive">
            {data.transactions.length === 0 ? (
              <EmptyState title="No transactions yet. Record a charge to get started." className="border-0" />
            ) : (
              <MobileCardsTable className="w-full text-sm">
                <thead className="sticky top-0 z-30 bg-muted">
                  <tr className="border-b text-start text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 text-end font-medium">Charge</th>
                    <th className="px-3 py-2 text-end font-medium">Payment</th>
                    <th className="px-3 py-2 text-end font-medium">Balance</th>
                    <th className="px-3 py-2 print:hidden">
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
                      <td className="px-3 py-2 text-muted-foreground">{tx.description || "—"}</td>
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
                      <td className="px-3 py-2 print:hidden">
                        {recordChanges.allowed && (
                          <Button
                            aria-label="Delete"
                            variant="ghost"
                            size="icon"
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
    <div className="flex items-center justify-between flex-wrap gap-2">
      <div className="flex items-center gap-3">
        <Button aria-label="Back" variant="ghost" size="icon" onClick={onBack} data-testid="button-back-transporters">
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
        <div>
          <h2 className="text-xl font-bold">{data.name}</h2>
          {data.phone && <p className="text-sm text-muted-foreground">{data.phone}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">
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
              onClick={() => setPaymentOpen(true)}
              data-testid="button-record-payment"
            >
              Record Payment
            </Button>
            <Button size="sm" onClick={() => setChargeOpen(true)} data-testid="button-record-charge">
              <Plus className="h-4 w-4 me-1" /> Record Charge
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
