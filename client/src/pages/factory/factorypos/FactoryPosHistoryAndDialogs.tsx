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
import type { PosSale } from "@/pages/factory/factorypos/types";
import type { DataTableColumn } from "@/components/ui/data-table";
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
import { DataTable } from "@/components/ui/data-table";

import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useCompany } from "@/contexts/CompanyContext";
import { formatNum } from "./utils";
import { factoryPosSalesColumns } from "./factoryPosSalesHistory";
import { FactoryPosPrintTemplate } from "./FactoryPosPrintTemplate";
import type { FactoryPosModel } from "./useFactoryPosModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage } from "@/i18n/catalog/factory-sales";
import { sumRowsByCurrency } from "@/lib/sumRows";

type PosHistoryAndDialogsRow = { sale: PosSale; pfx: string };

const NO_SALES: NonNullable<FactoryPosModel["sales"]> = [];

export function FactoryPosHistory({ model }: { model: FactoryPosModel }) {
  if (!model.showHistory) return null;
  return <FactoryPosHistoryCard model={model} />;
}

const SALE_NUMBER_TO_STATUS_COLUMNS: DataTableColumn<PosHistoryAndDialogsRow>[] = [
  {
    id: "saleNumber",
    header: <FactorySalesMessage k="factory-sales.sale2" />,
    className: "font-mono text-sm",
    cell: ({ sale }) => sale.saleNumber,
  },
  {
    id: "date",
    header: <FactorySalesMessage k="factory-sales.date" />,
    className: "text-sm",
    cell: ({ sale }) => sale.txDate,
  },
  {
    id: "customer",
    header: <FactorySalesMessage k="factory-sales.customer" />,
    className: "text-sm text-muted-foreground",
    cell: ({ sale }) => sale.customerName || "—",
  },
  {
    id: "total",
    header: <FactorySalesMessage k="factory-sales.total" />,
    numeric: true,
    className: "font-semibold",
    cell: ({ sale, pfx }) => (
      <>
        {pfx}
        {formatNum(sale.totalAmount)}
      </>
    ),
    total: (rows) =>
      sumRowsByCurrency(
        rows.filter(({ sale }) => sale.status !== "VOIDED"),
        ({ sale }) => sale.totalAmount,
        ({ pfx }) => pfx
      )
        .map(({ currency, total }) => currency + formatNum(total))
        .join(" · "),
  },
  {
    id: "status",
    header: <FactorySalesMessage k="factory-sales.status" />,
    cell: ({ sale }) => <Badge variant={sale.status === "VOIDED" ? "secondary" : "outline"}>{sale.status}</Badge>,
  },
];

function FactoryPosHistoryCard({ model }: { model: FactoryPosModel }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { salesLoading } = model;
  const { selectedCompany } = useCompany();
  const sales = model.sales ?? NO_SALES;
  const ruleRows = model.salesComplete ? sales : NO_SALES;
  const columnRules = useToolbarColumnRules(
    ruleRows,
    factoryPosSalesColumns,
    `factory-pos-sales:${selectedCompany?.id ?? "none"}`,
    "factory-pos-sales",
    t("factory-sales.salesHistory")
  );
  const shown = model.salesComplete ? columnRules.filteredRows : sales;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <History className="h-4 w-4" />
          {t("factory-sales.salesHistory2")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {salesLoading ? (
          <LoadingState className="rounded-none border-0 p-6" />
        ) : sales.length === 0 ? (
          <EmptyState title={t("factory-sales.noSalesYet")} className="rounded-none border-0 p-6" />
        ) : (
          <>
            <div className="px-4 pt-2">{columnRules.controls}</div>
            {columnRules.noMatches ? (
              <p className="p-6 text-center text-sm text-muted-foreground" data-testid="factory-pos-sales-no-matches">
                {t("factory-sales.noSalesMatchThe")}
              </p>
            ) : (
              <DataTable
                totalRows={model.salesComplete ? undefined : null}
                columns={[
                  ...SALE_NUMBER_TO_STATUS_COLUMNS,
                  {
                    id: "actions",
                    header: "",
                    label: t("factory-sales.actions"),
                    align: "end",
                    phone: "actions",
                    cell: ({ sale }) =>
                      sale.status !== "VOIDED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => model.setVoidId(sale.id)}
                          data-testid={`button-void-${sale.id}`}
                        >
                          {t("factory-sales.void")}
                        </Button>
                      ),
                  },
                ]}
                rows={shown.map((sale) => {
                  const pfx = sale.currencyCode !== "USD" ? `${sale.currencyCode} ` : "$";
                  return { sale, pfx };
                })}
                rowKey={({ sale }) => sale.id}
                rowProps={({ sale }) => ({ "data-testid": `row-sale-${sale.id}` })}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function FactoryPosDialogs({ model }: { model: FactoryPosModel }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <>
      {/* ── Print Dialog ── */}
      <AlertDialog open={model.showPrintDialog} onOpenChange={model.setShowPrintDialog}>
        <AlertDialogContent className="max-w-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-sales.printInvoice")}</AlertDialogTitle>
            <AlertDialogDescription>{t("factory-sales.saleRecordedSuccessfullyPrint")}</AlertDialogDescription>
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
              {t("factory-sales.close2")}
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
            <AlertDialogTitle>{t("factory-sales.voidThisSale")}</AlertDialogTitle>
            <AlertDialogDescription>{t("factory-sales.thisWillMarkThe")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => model.setVoidId(null)}>
              {t("factory-sales.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => model.voidId !== null && model.voidMutation.mutate(model.voidId)}
              disabled={model.voidMutation.isPending}
            >
              {model.voidMutation.isPending ? t("factory-sales.voiding") : t("factory-sales.voidSale")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
