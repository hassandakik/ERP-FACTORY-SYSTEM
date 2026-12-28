import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import type { ReactNode } from "react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";
import type { ControlledLoadedColumnRules } from "@/hooks/useLoadedTableColumnMenus";
import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { formatCount } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog } from "@/i18n/catalog/stockotw";

type ContainerRow = GroupedStockItem["containers"][number];

function ContainerTableHead({
  costFieldsAllowed,
  renderFilter,
}: {
  costFieldsAllowed: boolean;
  renderFilter?: (field: string, surface: "desktop" | "mobile") => ReactNode;
}) {
  return (
    <thead>
      <tr>
        <th>{renderFilter?.("container", "desktop") ?? uiLabel("container")}</th>
        <th className="text-end">{renderFilter?.("qty", "desktop") ?? uiLabel("quantity")}</th>
        <th>{renderFilter?.("supplier", "desktop") ?? uiLabel("supplier")}</th>
        {costFieldsAllowed && (
          <>
            <th className="text-end">{renderFilter?.("rate", "desktop") ?? uiLabel("rate")}</th>
            <th className="text-end">{renderFilter?.("cost", "desktop") ?? uiLabel("totalCost")}</th>
          </>
        )}
      </tr>
    </thead>
  );
}

function ContainerTableRow({
  row,
  testId,
  costFieldsAllowed,
  formatAmount,
}: {
  row: ContainerRow;
  testId: string;
  costFieldsAllowed: boolean;
  formatAmount: (amount: number) => string;
}) {
  return (
    <tr data-testid={testId}>
      <td className="font-mono p-2">{row.containerNumber}</td>
      <td className="text-end font-mono p-2">{formatCount(Math.round(row.quantity))}</td>
      <td className="p-2">{row.supplierName}</td>
      {costFieldsAllowed && (
        <>
          <td className="text-end font-mono p-2">{formatAmount(row.rate)}</td>
          <td className="text-end font-mono p-2">{formatAmount(row.cost)}</td>
        </>
      )}
    </tr>
  );
}

export function OtwContainerDetails({
  item,
  itemIndex,
  formatAmount,
  ready,
  costFieldsAllowed,
  scope,
  controlledRules,
}: {
  item: GroupedStockItem;
  itemIndex: number;
  formatAmount: (amount: number) => string;
  ready: boolean;
  costFieldsAllowed: boolean;
  scope: string;
  controlledRules: ControlledLoadedColumnRules;
}) {
  const { t } = useModuleTranslation(stockotwCatalog);
  const columns: StockReportColumn<ContainerRow>[] = [
    { id: "container", label: t("stockotw.container"), kind: "text", value: (r) => r.containerNumber },
    { id: "qty", label: t("stockotw.quantity"), kind: "number", value: (r) => r.quantity },
    { id: "supplier", label: t("stockotw.supplier"), kind: "text", value: (r) => r.supplierName },
    ...(costFieldsAllowed
      ? [
          { id: "rate", label: t("stockotw.rate"), kind: "number" as const, value: (r: ContainerRow) => r.rate },
          { id: "cost", label: t("stockotw.totalCost"), kind: "number" as const, value: (r: ContainerRow) => r.cost },
        ]
      : []),
  ];
  const menus = useStockReportColumnMenus(
    ready ? item.containers : [],
    columns,
    JSON.stringify([scope, item.stockItemName, ready]),
    "stock-otw-container",
    undefined,
    controlledRules
  );
  const isPhone = useErpPhoneLayout();
  const visible = ready ? menus.filteredRows : item.containers;
  const indexes = new Map(item.containers.map((row, index) => [row, index]));
  return (
    <div className="min-w-0 space-y-1">
      {ready && (
        <StockReportColumnControls menus={menus} phoneBreakpoint="sm" note={t("stockotw.containerFiltersAffectThis")} />
      )}
      <MobileCardsTable className="w-full text-xs">
        <ContainerTableHead
          costFieldsAllowed={costFieldsAllowed}
          renderFilter={ready && !isPhone ? menus.render : undefined}
        />
        <tbody>
          {!visible.length && (
            <tr>
              <td colSpan={costFieldsAllowed ? 5 : 3} className="p-3 text-center text-muted-foreground">
                {t("stockotw.noMatchingContainers")}
              </td>
            </tr>
          )}
          {visible.map((row) => (
            <ContainerTableRow
              key={indexes.get(row)}
              row={row}
              testId={`row-container-${itemIndex}-${indexes.get(row)}`}
              costFieldsAllowed={costFieldsAllowed}
              formatAmount={formatAmount}
            />
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
