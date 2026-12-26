/**
 * One invoice (customer order) row in the Factory Invoices table.
 *
 * Extracted from FactoryInvoices.tsx during the P1 god-file split. Owns the
 * per-row cells, the drag-handle affordance, the download menu, and the
 * revert/delete confirmations. All data access and mutations stay in the
 * page and are injected through context props.
 */

import { GripVertical } from "lucide-react";
import { MoveButtons } from "@/components/ui/move-buttons";
import { TableCell, TableRow } from "@/components/ui/table";
import { invoiceExtrasTotal, getLoadedBalesColorClass } from "./invoiceCalculations";
import { EditableShippingCell } from "./EditableShippingCell";
import { LoadingAgentCell } from "./LoadingAgentCell";
import { fmtKg, type InvoiceOrderRowProps } from "./InvoiceOrderRowParts";
import { useInvoiceOrderRowState } from "./useInvoiceOrderRowState";
import { InvoiceOrderRowTableCell } from "./InvoiceOrderRowTableCell";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
export {
  fmtKg,
  type EditableShippingField,
  type InvoiceColumnKey,
  type InvoiceOrderRowContext,
} from "./InvoiceOrderRowParts";

export function InvoiceOrderRow(props: InvoiceOrderRowProps) {
  const {
    order,
    indented,
    disableReorder = false,
    isDropTarget,
    isDragging,
    onDragStart,
    onDragOver,
    onDrop,
    onDragEnd,
    formatDisplayDate,
    onRowClick,
    onToggleHideOrder,
    onDownload,
    isAdmin,
    unfinalizePending,
    onRevertOrder,
    onDeleteOrder,
    onChangeCustomer,
  } = props;
  const state = useInvoiceOrderRowState({
    order,
    formatDisplayDate,
  });
  const { recordChanges, recordChangeReason } = state;
  return (
    <TableRow
      key={order.id}
      className={`cursor-pointer transition-colors hover:bg-blue-500/[0.04] dark:hover:bg-blue-400/[0.06] ${order.isHidden ? "opacity-50" : ""} ${
        !indented && isDropTarget ? "border-t-2 border-primary" : ""
      } ${!indented && isDragging ? "opacity-40" : ""}`}
      draggable={!indented && !disableReorder}
      onDragStart={!indented && !disableReorder ? onDragStart : undefined}
      onDragOver={!indented && !disableReorder ? onDragOver : undefined}
      onDrop={!indented && !disableReorder ? onDrop : undefined}
      onDragEnd={!indented && !disableReorder ? onDragEnd : undefined}
      onClick={() => onRowClick(order)}
      data-testid={`row-order-${order.id}`}
    >
      <ReorderCell row={props} />
      <TableCell data-testid={`text-customer-name-${order.id}`}>
        {indented ? <span className="ps-5 text-muted-foreground/50 text-xs">↳</span> : order.customerName}
      </TableCell>
      <ShippingCells row={props} />
      <StatusCells row={props} state={state} />
      <LoadingProgressCells row={props} state={state} />
      <InvoiceTotalCells row={props} />
      <InvoiceOrderRowTableCell
        isAdmin={isAdmin}
        onChangeCustomer={onChangeCustomer}
        onDeleteOrder={onDeleteOrder}
        onDownload={onDownload}
        onRevertOrder={onRevertOrder}
        onRowClick={onRowClick}
        onToggleHideOrder={onToggleHideOrder}
        order={order}
        recordChangeReason={recordChangeReason}
        recordChanges={recordChanges}
        unfinalizePending={unfinalizePending}
      />
    </TableRow>
  );
}

/** Drag handle, only for top-level (non-indented) rows. */
function ReorderCell({ row }: { row: InvoiceOrderRowProps }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { order, indented, disableReorder = false, onMoveUp, onMoveDown } = row;
  return (
    <TableCell className="w-7 px-1" onClick={(e) => e.stopPropagation()}>
      {!indented && !disableReorder && (
        <>
          <GripVertical className="h-4 w-4 text-muted-foreground/30 hover:text-muted-foreground cursor-grab active:cursor-grabbing max-sm:hidden pointer-coarse:hidden" />
          <MoveButtons
            label={order.customerName ?? t("factory-sales.loading4")}
            onMoveUp={onMoveUp}
            onMoveDown={onMoveDown}
          />
        </>
      )}
    </TableCell>
  );
}

type RowState = ReturnType<typeof useInvoiceOrderRowState>;

function ShippingCells({ row }: { row: InvoiceOrderRowProps }) {
  const { order, isColumnVisible, onSaveShippingField } = row;
  return (
    <>
      {isColumnVisible("loading") && (
        <TableCell className="font-mono text-sm text-muted-foreground" data-testid={`text-loading-number-${order.id}`}>
          #{order.id}
        </TableCell>
      )}
      {isColumnVisible("proforma") && (
        <TableCell className="text-sm text-muted-foreground" data-testid={`text-proforma-${order.id}`}>
          {order.proformaName || <span className="text-muted-foreground/50">—</span>}
        </TableCell>
      )}
      {isColumnVisible("container") && (
        <TableCell className="font-mono text-sm" data-testid={`text-container-${order.id}`}>
          <EditableShippingCell
            orderId={order.id}
            field="containerNumber"
            value={order.containerNumber}
            maxLength={100}
            onSave={onSaveShippingField}
          />
        </TableCell>
      )}
      {isColumnVisible("bookingInfo") && (
        <TableCell className="text-sm max-w-[180px]" data-testid={`text-booking-info-${order.id}`}>
          <EditableShippingCell
            orderId={order.id}
            field="bookingInfo"
            value={order.bookingInfo}
            maxLength={2000}
            onSave={onSaveShippingField}
          />
        </TableCell>
      )}
      {isColumnVisible("agent") && (
        <TableCell className="min-w-[170px]" data-testid={`text-agent-${order.id}`}>
          <LoadingAgentCell order={order} onSave={onSaveShippingField} />
        </TableCell>
      )}
      {isColumnVisible("destination") && (
        <TableCell className="text-sm" data-testid={`text-destination-${order.id}`}>
          <EditableShippingCell
            orderId={order.id}
            field="destination"
            value={order.destination}
            maxLength={500}
            onSave={onSaveShippingField}
          />
        </TableCell>
      )}
      {isColumnVisible("notes") && (
        <TableCell className="text-sm max-w-[200px]" data-testid={`text-notes-${order.id}`}>
          <EditableShippingCell
            orderId={order.id}
            field="containerNotes"
            value={order.containerNotes}
            maxLength={10000}
            multiline
            onSave={onSaveShippingField}
          />
        </TableCell>
      )}
    </>
  );
}

function StatusCells({ row, state }: { row: InvoiceOrderRowProps; state: RowState }) {
  const { order, isColumnVisible, getStatusBadge } = row;
  const { displayDate } = state;
  return (
    <>
      {isColumnVisible("date") && (
        <TableCell className="font-mono text-sm" data-testid={`text-order-date-${order.id}`}>
          {displayDate}
        </TableCell>
      )}
      {isColumnVisible("status") && <TableCell>{getStatusBadge(order.status)}</TableCell>}
    </>
  );
}

function LoadingProgressCells({ row, state }: { row: InvoiceOrderRowProps; state: RowState }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { order, isColumnVisible } = row;
  const { remaining, expected, overloaded } = state;
  return (
    <>
      {isColumnVisible("bales") && (
        <TableCell
          className="text-end font-mono text-sm font-semibold tabular-nums"
          data-testid={`text-total-bales-${order.id}`}
        >
          <span className={getLoadedBalesColorClass(order.totalQtyBales ?? 0)}>{order.totalQtyBales ?? "-"}</span>
        </TableCell>
      )}
      {isColumnVisible("weight") && (
        <TableCell className="text-end font-mono text-sm" data-testid={`text-weight-${order.id}`}>
          {fmtKg(order.totalWeightKg)}
        </TableCell>
      )}
      {isColumnVisible("remaining") && (
        <TableCell className="text-end font-mono" data-testid={`text-remaining-${order.id}`}>
          {expected <= 0 ? (
            <span className="text-muted-foreground/40">—</span>
          ) : remaining > 0 ? (
            <span className="text-destructive-soft-foreground font-medium">{remaining}</span>
          ) : overloaded > 0 ? (
            <span className="text-warning-soft-foreground font-medium">+{overloaded}</span>
          ) : (
            <span className="text-success-soft-foreground font-medium">{t("factory-sales.done")}</span>
          )}
        </TableCell>
      )}
    </>
  );
}

function InvoiceTotalCells({ row }: { row: InvoiceOrderRowProps }) {
  const { order, isColumnVisible } = row;
  const extras = invoiceExtrasTotal([order]);
  return (
    <>
      {isColumnVisible("extras") && (
        <TableCell className="text-end font-mono text-sm" data-testid={`text-extras-${order.id}`}>
          {extras === 0 ? (
            <span className="text-muted-foreground/40">—</span>
          ) : (
            <div className="flex flex-col items-end gap-0.5">
              <strong>${formatNumber(extras, { maximumFractionDigits: 2 })}</strong>
              {[
                ["trips", order.tripChargesTotal],
                ["freight", order.freightAmount],
                ["other", order.otherChargesTotal],
              ].map(([label, amount]) =>
                Number(amount) ? (
                  <span key={label} className="text-muted-foreground text-xs whitespace-nowrap">
                    ${formatNumber(Number(amount), { maximumFractionDigits: 2 })} {label}
                  </span>
                ) : null
              )}
            </div>
          )}
        </TableCell>
      )}
      {isColumnVisible("total") && (
        <TableCell className="text-end font-mono font-semibold" data-testid={`text-grand-total-${order.id}`}>
          ${formatNumber(parseFloat(order.grandTotal || "0"), { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
        </TableCell>
      )}
    </>
  );
}
