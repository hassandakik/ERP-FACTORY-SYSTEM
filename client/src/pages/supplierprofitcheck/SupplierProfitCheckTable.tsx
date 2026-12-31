import { usePartnerName } from "@/hooks/usePartnerName";
import type { ColVisibility } from "./types";
import type { JSX } from "react";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Package } from "lucide-react";
import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProfitCell } from "./components/ProfitCell";
import { StatusBadge } from "./components/StatusBadge";
import { QuantityCell } from "./SupplierProfitCheckTableQuantity";
import type { ComputedRow } from "./types";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ErpMobileRecordList } from "@/components/ui/erp-mobile-records";
import { AverageSellValue, DubaiPriceValue, ProfitCard, type ProfitModel } from "./SupplierProfitCheckTableParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";
/** Column headings of the shown columns. */
function ProfitCheckHeadings({
  visibility,
  renderHeader,
}: {
  visibility: ColVisibility;
  renderHeader: () => false | JSX.Element;
}) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const partner = usePartnerName();
  return (
    <TableHeader className="sticky top-0 z-30">
      <TableRow className="bg-muted/60 border-b-2 hover:bg-muted/60">
        {visibility.code && <Header className="min-w-[90px]">{uiLabel("code")}</Header>}
        {visibility.name && <Header className="min-w-[200px]">{uiLabel("name")}</Header>}
        {visibility.salesQty && <Header className="text-end min-w-[80px]">{t("supplierprofitcheck.salesQty")}</Header>}
        {renderHeader()}
        {visibility.dubaiPrice && (
          <TableHead className="text-end min-w-[110px] text-[11px] font-bold uppercase tracking-wide">
            <span className="text-warning-soft-foreground">{t("supplierprofitcheck.dubaiPrice")}</span>
            <div className="font-normal text-muted-foreground normal-case text-[11px]">
              {t("supplierprofitcheck.poRate")}
            </div>
          </TableHead>
        )}
        {visibility.extraPerBale && (
          <TableHead className="text-end min-w-[90px] text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            {t("supplierprofitcheck.extraBale")}
            <div className="font-normal normal-case text-[11px]">{t("supplierprofitcheck.freightDuties")}</div>
          </TableHead>
        )}
        {visibility.landingCost && (
          <TableHead className="text-end min-w-[110px] text-[11px] font-bold uppercase tracking-wide">
            <span className="text-blue-500">{t("supplierprofitcheck.landingCost")}</span>
            <div className="font-normal text-muted-foreground normal-case text-[11px]">
              {t("supplierprofitcheck.dubaiExtra")}
            </div>
          </TableHead>
        )}
        {visibility.costProfit && (
          <TableHead className="text-end min-w-[130px] text-[11px] font-bold uppercase tracking-wide">
            <span className="text-success-soft-foreground">{t("supplierprofitcheck.costProfit")}</span>
            <div className="font-normal text-muted-foreground normal-case text-[11px]">
              {t("supplierprofitcheck.sellLanding")}
            </div>
          </TableHead>
        )}
        {visibility.status && <Header className="min-w-[100px]">{uiLabel("status")}</Header>}
        {visibility.qtyToOrder && (
          <Header className="text-end min-w-[100px]">{t("supplierprofitcheck.qtyToOrder")}</Header>
        )}
        {visibility.inventoryAvgCost && (
          <Header className="text-end min-w-[130px]">{t("supplierprofitcheck.invAvgCost")}</Header>
        )}
        {visibility.hassanPrice && (
          <Header className="text-end min-w-[110px]">{t("supplierprofitcheck.hassanPrice", partner)}</Header>
        )}
        {visibility.hassanProfit && (
          <Header className="text-end min-w-[120px]">{t("supplierprofitcheck.hassanProfit", partner)}</Header>
        )}
        {visibility.currentStock && <Header className="text-end min-w-[100px]">{uiLabel("stock")}</Header>}
      </TableRow>
    </TableHeader>
  );
}

export function SupplierProfitCheckTable({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const isPhone = useErpPhoneLayout();
  if (!model.loaded) return null;
  const visibility = model.colVisibility;
  if (isPhone) {
    return (
      <ErpMobileRecordList
        isEmpty={model.filteredRows.length === 0}
        empty={t("supplierprofitcheck.noItemsMatchYour")}
        data-testid="profit-check-cards"
      >
        {model.filteredRows.map((row) => (
          <ProfitCard key={row.stockItemId} row={row} model={model} />
        ))}
      </ErpMobileRecordList>
    );
  }
  const renderHeader = () =>
    visibility.avgSell && (
      <Header className="text-end min-w-[100px]">
        {model.sellPriceSource === "location_group"
          ? t("supplierprofitcheck.groupSell")
          : t("supplierprofitcheck.avgSell")}
      </Header>
    );
  const renderTableBody = () => (
    <TableBody>
      {model.filteredRows.length === 0 ? (
        <TableRow>
          <TableCell colSpan={model.visibleColCount} className="text-center py-16 text-muted-foreground">
            <Package className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm">{t("supplierprofitcheck.noItemsMatchYour")}</p>
          </TableCell>
        </TableRow>
      ) : (
        model.filteredRows.map((row, index) => (
          <ProfitRow key={row.stockItemId} row={row} index={index} model={model} />
        ))
      )}
    </TableBody>
  );
  return (
    <div className="rounded-xl border overflow-hidden">
      <ErpListTable pageKey="supplier-profit-check" scrollLabel={t("supplierprofitcheck.supplierProfitCheck2")}>
        <ProfitCheckHeadings visibility={visibility} renderHeader={renderHeader} />
        {renderTableBody()}
      </ErpListTable>
    </div>
  );
}
function Header({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <TableHead className={`${className} text-[11px] font-bold uppercase tracking-wide text-muted-foreground`}>
      {children}
    </TableHead>
  );
}

function ProfitRow({ row, index, model }: { row: ComputedRow; index: number; model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const visibility = model.colVisibility;
  const isLosing = row.computedStatus === "losing";
  const isNoData = row.computedStatus === "no_sales_data";
  const isNoGroupPrice = model.sellPriceSource === "location_group" && row.groupSellingPrice == null;
  const rowClass = [
    row.unresolved
      ? "border-s-2 border-s-warning bg-warning-soft"
      : lossBorderClass(isLosing, isNoGroupPrice, isNoData, index),
    "hover:bg-muted/40 transition-colors",
  ].join(" ");
  const renderTableCell = () =>
    visibility.name && (
      <TableCell className="font-medium text-sm py-2.5">
        <div>{row.name}</div>
        {row.unresolved && (
          <div className="text-[11px] text-warning-soft-foreground font-medium">
            {t("supplierprofitcheck.unresolvedStockCode")}
          </div>
        )}
      </TableCell>
    );
  return (
    <TableRow className={rowClass} data-testid={`row-item-${row.stockItemId}`}>
      {visibility.code && <TableCell className="font-mono text-xs text-muted-foreground py-2.5">{row.code}</TableCell>}
      {renderTableCell()}
      {visibility.salesQty && (
        <TableCell className="text-end font-mono text-sm py-2.5">
          {row.salesQty > 0 ? (
            row.salesQty.toLocaleString("en-US")
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}
      {visibility.avgSell && <AverageSellCell row={row} model={model} />}
      {visibility.dubaiPrice && <DubaiPriceCell row={row} model={model} />}
      {visibility.extraPerBale && (
        <TableCell className="text-end text-sm py-2.5">
          {model.extraCostPerBale > 0 ? (
            <span className="font-mono text-warning-soft-foreground">
              {formatDisplayUsd(model.extraCostPerBale, 2)}
            </span>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}
      {visibility.landingCost && (
        <TableCell className="text-end text-sm font-medium py-2.5 bg-blue-500/5">
          {row.landingCost != null ? (
            <span className="text-blue-600 dark:text-blue-400 tabular-nums">
              {formatDisplayUsd(row.landingCost, 2)}
            </span>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}
      {visibility.costProfit && (
        <TableCell className="py-2.5">
          <ProfitCell value={row.costProfit} pct={row.costProfitPct} />
        </TableCell>
      )}
      {visibility.status && (
        <TableCell className="py-2.5">
          {row.unresolved ? (
            <span className="inline-flex items-center rounded-md border border-warning-soft-border bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning-soft-foreground">
              {t("supplierprofitcheck.unresolved")}
            </span>
          ) : (
            <StatusBadge status={row.computedStatus} />
          )}
        </TableCell>
      )}
      {visibility.qtyToOrder && <QuantityCell row={row} model={model} />}
      <SupplierProfitTailCells row={row} model={model} />
    </TableRow>
  );
}

function AverageSellCell({ row, model }: { row: ComputedRow; model: ProfitModel }) {
  return (
    <TableCell className="text-end text-sm font-medium py-2.5">
      <AverageSellValue row={row} model={model} />
    </TableCell>
  );
}

function DubaiPriceCell({ row, model }: { row: ComputedRow; model: ProfitModel }) {
  return (
    <TableCell className="text-end text-sm py-2.5 bg-warning-soft">
      <DubaiPriceValue row={row} model={model} />
    </TableCell>
  );
}

function SupplierProfitTailCells({ row, model }: { row: ComputedRow; model: ProfitModel }) {
  const visibility = model.colVisibility;
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <>
      {visibility.inventoryAvgCost && (
        <TableCell className="text-end text-sm font-mono text-muted-foreground py-2.5">
          {formatDisplayUsd(row.inventoryAvgCost, 2)}
        </TableCell>
      )}
      {visibility.hassanPrice && (
        <TableCell className="text-end text-sm font-mono py-2.5">
          {row.configPrice > 0 ? (
            formatDisplayUsd(row.configPrice, 2)
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      )}
      {visibility.hassanProfit && (
        <TableCell className="py-2.5">
          <ProfitCell
            value={row.hassanProfit}
            pct={row.configPrice > 0 ? (row.hassanProfit / row.configPrice) * 100 : null}
          />
        </TableCell>
      )}
      {visibility.currentStock && (
        <TableCell className="text-end text-sm font-mono text-muted-foreground py-2.5">
          {row.currentStock > 0 ? row.currentStock.toLocaleString() : <span className="text-xs">—</span>}
        </TableCell>
      )}
    </>
  );
}

function lossBorderClass(isLosing: boolean, isNoGroupPrice: boolean, isNoData: boolean, index: number) {
  return isLosing
    ? "border-s-2 border-s-destructive bg-destructive-soft"
    : isNoGroupPrice
      ? "border-s-2 border-s-warning bg-warning-soft"
      : isNoData
        ? "bg-warning-soft"
        : index % 2 === 1
          ? "bg-muted/20"
          : "";
}
