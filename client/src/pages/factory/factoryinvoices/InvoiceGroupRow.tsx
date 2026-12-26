import type { CustomerGroupTotals } from "@/pages/factory/factoryinvoices/invoiceCalculations";
/**
 * Customer group row for the Factory Invoices table: the bold summary row
 * for a customer with multiple loadings plus the indented child rows when
 * expanded.
 *
 * Extracted from FactoryInvoices.tsx during the P1 god-file split. Group
 * totals come from invoiceCalculations; child rows are InvoiceOrderRow with
 * the same shared context.
 */

import type { DragEvent } from "react";
import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MoveButtons } from "@/components/ui/move-buttons";
import { TableCell, TableRow } from "@/components/ui/table";
import {
  invoiceExtrasTotal,
  computeGroupTotals,
  getLoadedBalesColorClass,
  type CustomerOrderGroup,
} from "./invoiceCalculations";
import { fmtKg, InvoiceOrderRow, type InvoiceOrderRowContext } from "./InvoiceOrderRow";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage, factorySalesText } from "@/i18n/catalog/factory-sales";

interface InvoiceGroupRowProps extends InvoiceOrderRowContext {
  group: CustomerOrderGroup;
  isExpanded: boolean;
  isDropTarget: boolean;
  isDragging: boolean;
  onToggleExpand: (customerId: number) => void;
  onDragStart: () => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function InvoiceGroupRow({
  group,
  isExpanded,
  isDropTarget,
  isDragging,
  onToggleExpand,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveUp,
  onMoveDown,
  ...orderRowContext
}: InvoiceGroupRowProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const extras = invoiceExtrasTotal(group.orders);
  const totals = computeGroupTotals(group.orders);
  const resolveTotalsTotalRemainingClass = createResolveTotalsTotalRemainingClass({ totals, t });
  const resolveClassName = () =>
    `cursor-pointer bg-blue-500/[0.055] font-medium hover:bg-blue-500/[0.09] dark:bg-blue-500/[0.08] ${
      isDropTarget ? "border-t-2 border-primary" : ""
    } ${isDragging ? "opacity-40" : ""}`;
  return (
    <>
      {/* Group summary row */}
      <TableRow
        key={`group-${group.customerId}`}
        className={resolveClassName()}
        draggable
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        onClick={() => onToggleExpand(group.customerId)}
        data-testid={`row-group-${group.customerId}`}
      >
        {/* Drag handle */}
        <TableCell className="w-7 px-1" onClick={(e) => e.stopPropagation()}>
          <GripVertical className="h-4 w-4 text-muted-foreground/30 hover:text-muted-foreground cursor-grab active:cursor-grabbing max-sm:hidden pointer-coarse:hidden" />
          <MoveButtons label={group.customerName} onMoveUp={onMoveUp} onMoveDown={onMoveDown} />
        </TableCell>
        {renderTableCell(group, isExpanded)}
        {orderRowContext.isColumnVisible("loading") && (
          <TableCell className="text-muted-foreground text-sm">—</TableCell>
        )}
        {orderRowContext.isColumnVisible("proforma") && <TableCell />}
        {orderRowContext.isColumnVisible("container") && <TableCell />}
        {orderRowContext.isColumnVisible("bookingInfo") && <TableCell />}
        {orderRowContext.isColumnVisible("agent") && <TableCell />}
        {orderRowContext.isColumnVisible("destination") && <TableCell />}
        {orderRowContext.isColumnVisible("notes") && <TableCell />}
        {orderRowContext.isColumnVisible("date") && <TableCell />}
        {orderRowContext.isColumnVisible("status") && <TableCell />}
        {orderRowContext.isColumnVisible("bales") && (
          <TableCell className="text-end font-mono text-sm font-semibold tabular-nums">
            <span className={getLoadedBalesColorClass(totals.totalBales)}>{totals.totalBales}</span>
          </TableCell>
        )}
        {orderRowContext.isColumnVisible("weight") && (
          <TableCell className="text-end font-mono text-sm">{fmtKg(totals.totalWeightKg)}</TableCell>
        )}
        {orderRowContext.isColumnVisible("remaining") && (
          <TableCell className="text-end font-mono">{resolveTotalsTotalRemainingClass()}</TableCell>
        )}
        {orderRowContext.isColumnVisible("extras") && (
          <TableCell className="text-end font-mono">{formatExtras(extras)}</TableCell>
        )}
        {orderRowContext.isColumnVisible("total") && (
          <TableCell className="text-end font-mono">
            ${formatNumber(totals.totalAmount, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </TableCell>
        )}
        <TableCell />
      </TableRow>
      {/* Expanded individual rows */}
      {isExpanded &&
        group.orders.map((order) => (
          <InvoiceOrderRow
            key={order.id}
            order={order}
            indented
            isDropTarget={false}
            isDragging={false}
            onDragStart={() => undefined}
            onDragOver={() => undefined}
            onDrop={() => undefined}
            onDragEnd={() => undefined}
            {...orderRowContext}
          />
        ))}
    </>
  );
}
function renderTableCell(group: InvoiceGroupRowProps["group"], isExpanded: boolean) {
  return (
    <TableCell data-testid={`text-group-customer-${group.customerId}`}>
      <div className="flex items-center gap-2">
        {isExpanded ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
        )}
        <span>{group.customerName}</span>
        <Badge variant="outline" className="text-xs font-normal">
          <FactorySalesMessage k="factory-sales.loadings" params={{ count: group.orders.length }} />
        </Badge>
      </div>
    </TableCell>
  );
}

function formatExtras(extras: number) {
  return extras ? `${formatNumber(extras, { maximumFractionDigits: 2 })}` : "—";
}

function createResolveTotalsTotalRemainingClass({
  totals,
  t,
}: {
  totals: CustomerGroupTotals;
  t: typeof factorySalesText;
}) {
  return () =>
    totals.totalRemaining > 0 ? (
      <span className="text-destructive-soft-foreground">{totals.totalRemaining}</span>
    ) : totals.totalOverloaded > 0 ? (
      <span className="text-warning-soft-foreground">+{totals.totalOverloaded}</span>
    ) : (
      <span className="text-success-soft-foreground">{t("factory-sales.done")}</span>
    );
}
