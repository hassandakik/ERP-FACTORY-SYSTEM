/**
 * Sales history table and the two Factory POS dialogs (print prompt with the
 * hidden receipt, and the void confirmation).
 *
 * Split out of FactoryPOS.tsx unchanged: history rows still use each sale's
 * own currency prefix, and voided sales still hide the Void action.
 *
 * Sale #, Date, Customer and Status column rules apply only when every page of
 * the company's history arrived (see factoryPosSalesHistory.ts); a history the
 * page cap cut short is listed without rules.
 */
import { History } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useCompany } from "@/contexts/CompanyContext";
import { formatNum } from "./utils";
import { factoryPosSalesColumns } from "./factoryPosSalesHistory";
import { FactoryPosPrintTemplate } from "./FactoryPosPrintTemplate";
import type { FactoryPosModel } from "./useFactoryPosModel";

const NO_SALES: NonNullable<FactoryPosModel["sales"]> = [];

export function FactoryPosHistory({ model }: { model: FactoryPosModel }) {
  if (!model.showHistory) return null;
  return <FactoryPosHistoryCard model={model} />;
}

function FactoryPosHistoryCard({ model }: { model: FactoryPosModel }) {
  const { salesLoading } = model;
  const { selectedCompany } = useCompany();
  const sales = model.sales ?? NO_SALES;
  const ruleRows = model.salesComplete ? sales : NO_SALES;
  const columnRules = useToolbarColumnRules(
    ruleRows,
    factoryPosSalesColumns,
    `factory-pos-sales:${selectedCompany?.id ?? "none"}`,
    "factory-pos-sales",
    "Sales history"
  );
  const shown = model.salesComplete ? columnRules.filteredRows : sales;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <History className="h-4 w-4" />
          Sales History
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {salesLoading ? (
          <LoadingState className="rounded-none border-0 p-6" />
        ) : sales.length === 0 ? (
          <EmptyState title="No sales yet" className="rounded-none border-0 p-6" />
        ) : (
          <>
            <div className="px-4 pt-2">{columnRules.controls}</div>
            {columnRules.noMatches ? (
              <p className="p-6 text-center text-sm text-muted-foreground" data-testid="factory-pos-sales-no-matches">
                No sales match the column filters.
              </p>
            ) : (
              <Table mobileLayout="cards">
                <TableHeader>
                  <TableRow>
                    <TableHead>Sale #</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-end">Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((sale) => {
                    const pfx = sale.currencyCode !== "USD" ? `${sale.currencyCode} ` : "$";
                    return (
                      <TableRow key={sale.id} data-testid={`row-sale-${sale.id}`}>
                        <TableCell className="font-mono text-sm">{sale.saleNumber}</TableCell>
                        <TableCell className="text-sm">{sale.txDate}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{sale.customerName || "—"}</TableCell>
                        <TableCell className="text-end font-semibold tabular-nums">
                          {pfx}
                          {formatNum(sale.totalAmount)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={sale.status === "VOIDED" ? "secondary" : "outline"}>{sale.status}</Badge>
                        </TableCell>
                        <TableCell className="text-end">
                          {sale.status !== "VOIDED" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-xs text-destructive"
                              onClick={() => model.setVoidId(sale.id)}
                              data-testid={`button-void-${sale.id}`}
                            >
                              Void
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function FactoryPosDialogs({ model }: { model: FactoryPosModel }) {
  return (
    <>
      {/* ── Print Dialog ── */}
      <AlertDialog open={model.showPrintDialog} onOpenChange={model.setShowPrintDialog}>
        <AlertDialogContent className="max-w-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Print Invoice</AlertDialogTitle>
            <AlertDialogDescription>Sale recorded successfully. Print the invoice?</AlertDialogDescription>
          </AlertDialogHeader>

          {/* Hidden Print Template */}
          <FactoryPosPrintTemplate
            printRef={model.printRef}
            savedSale={model.savedSale}
            printUserName={model.printUserName}
            fmtPrint={model.fmtPrint}
            fmtPrintAmt={model.fmtPrintAmt}
          />

          <AlertDialogFooter>
            <Button variant="outline" onClick={() => model.setShowPrintDialog(false)} data-testid="button-cancel-print">
              Close
            </Button>
            <ExportButton
              kind="print"
              variant="default"
              onClick={model.handlePrint}
              className="gap-2"
              data-testid="button-print-invoice"
            />
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Void confirmation ── */}
      <AlertDialog open={model.voidId !== null} onOpenChange={() => model.setVoidId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Void this sale?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the sale as voided and restore the bale inventory. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => model.setVoidId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => model.voidId !== null && model.voidMutation.mutate(model.voidId)}
              disabled={model.voidMutation.isPending}
            >
              {model.voidMutation.isPending ? "Voiding..." : "Void Sale"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
