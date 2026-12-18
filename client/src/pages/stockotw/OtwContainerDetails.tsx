import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";
import type { ControlledLoadedColumnRules } from "@/hooks/useLoadedTableColumnMenus";
import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { formatCount } from "@/lib/format";

type ContainerRow = GroupedStockItem["containers"][number];

function ContainerTableHead({ costFieldsAllowed }: { costFieldsAllowed: boolean }) {
  return (
    <thead>
      <tr>
        <th>{uiLabel("container")}</th>
        <th className="text-end">{uiLabel("quantity")}</th>
        <th>{uiLabel("supplier")}</th>
        {costFieldsAllowed && (
          <>
            <th className="text-end">{uiLabel("rate")}</th>
            <th className="text-end">{uiLabel("totalCost")}</th>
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
  const columns: StockReportColumn<ContainerRow>[] = [
    { id: "container", label: "Container", kind: "text", value: (r) => r.containerNumber },
    { id: "qty", label: "Quantity", kind: "number", value: (r) => r.quantity },
    { id: "supplier", label: "Supplier", kind: "text", value: (r) => r.supplierName },
    ...(costFieldsAllowed
      ? [
          { id: "rate", label: "Rate", kind: "number" as const, value: (r: ContainerRow) => r.rate },
          { id: "cost", label: "Total Cost", kind: "number" as const, value: (r: ContainerRow) => r.cost },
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
  const visible = ready ? menus.filteredRows : item.containers;
  const indexes = new Map(item.containers.map((row, index) => [row, index]));
  return (
    <div className="min-w-0 space-y-1">
      {ready && (
        <StockReportColumnControls menus={menus} allSurfaces note="Container filters affect this expanded item only." />
      )}
      <MobileCardsTable className="w-full text-xs">
        <ContainerTableHead costFieldsAllowed={costFieldsAllowed} />
        <tbody>
          {!visible.length && (
            <tr>
              <td colSpan={costFieldsAllowed ? 5 : 3} className="p-3 text-center text-muted-foreground">
                No matching containers.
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
