// Columns of the invoices table (./FactoryInvoicesSection.tsx): one customer order, or a customer's group of them.
import type { DragEvent, ReactNode } from "react";
import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DataTableColumn, DataTableColumnInput } from "@/components/ui/data-table";
import { MoveButtons } from "@/components/ui/move-buttons";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { FactorySalesMessage, type factorySalesText } from "@/i18n/catalog/factory-sales";
import { getFactoryInvoiceDate, type CustomerOrderGroup } from "./invoiceCalculations";
import { EditableShippingCell } from "./EditableShippingCell";
import { InvoiceOrderActions } from "./InvoiceOrderActions";
import { type InvoiceColumnKey, type InvoiceOrderRowContext } from "./InvoiceOrderRowParts";
import { progressColumns, totalColumns } from "./invoiceFigureColumns";
import { LoadingAgentCell } from "./LoadingAgentCell";
import type { CustomerOrder } from "./types";

/** How a customer is moved in the list: dragged, or with the touch buttons. */
export interface InvoiceReorder {
  isDropTarget: boolean;
  isDragging: boolean;
  onDragStart: () => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
  /** Touch alternative to dragging; undefined when the row is already first / last. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

/** One order (indented under its opened customer), or the bold summary of a customer with several loadings. */
export type InvoiceTableRow =
  | { kind: "order"; order: CustomerOrder; indented: boolean; reorder?: InvoiceReorder }
  | { kind: "group"; group: CustomerOrderGroup; isExpanded: boolean; reorder: InvoiceReorder };

export type InvoiceColumn = DataTableColumn<InvoiceTableRow>;

export interface InvoiceColumnContext extends InvoiceOrderRowContext {
  t: typeof factorySalesText;
  recordChanges: ExistingRecordChangeAccess;
}

const missing = <span className="text-muted-foreground/50">—</span>;

/** A column of the order's own details, empty on a customer's summary row. */
function orderColumn(
  id: InvoiceColumnKey,
  header: ReactNode,
  testId: string | null,
  className: string | undefined,
  cell: (order: CustomerOrder) => ReactNode
): InvoiceColumn {
  return {
    id,
    header,
    className: (row) => (row.kind === "order" ? className : undefined),
    cellProps: (row) => (row.kind === "order" && testId ? { "data-testid": `${testId}-${row.order.id}` } : {}),
    cell: (row) => row.kind === "order" && cell(row.order),
  };
}

function customerColumns(t: InvoiceColumnContext["t"]): InvoiceColumn[] {
  return [
    {
      id: "reorder",
      header: "",
      label: t("factory-sales.dragToReorder"),
      headerClassName: "w-7 px-1",
      className: "w-7 px-1",
      phone: "actions",
      cellProps: () => ({ onClick: (e) => e.stopPropagation() }),
      cell: (row) => {
        if (!row.reorder) return null;
        return (
          <>
            <GripVertical className="h-4 w-4 text-muted-foreground/30 hover:text-muted-foreground cursor-grab active:cursor-grabbing max-sm:hidden pointer-coarse:hidden" />
            <MoveButtons
              label={
                row.kind === "group" ? row.group.customerName : (row.order.customerName ?? t("factory-sales.loading4"))
              }
              onMoveUp={row.reorder.onMoveUp}
              onMoveDown={row.reorder.onMoveDown}
            />
          </>
        );
      },
    },
    {
      id: "customer",
      header: uiLabel("customer"),
      phone: "title",
      cellProps: (row) => ({
        "data-testid":
          row.kind === "group" ? `text-group-customer-${row.group.customerId}` : `text-customer-name-${row.order.id}`,
      }),
      cell: (row) =>
        row.kind === "group" ? (
          <GroupName group={row.group} isExpanded={row.isExpanded} />
        ) : row.indented ? (
          <span className="ps-5 text-muted-foreground/50 text-xs">↳</span>
        ) : (
          row.order.customerName
        ),
    },
  ];
}

function GroupName({ group, isExpanded }: { group: CustomerOrderGroup; isExpanded: boolean }) {
  return (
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
  );
}

function shippingColumns({ t, onSaveShippingField }: InvoiceColumnContext): InvoiceColumn[] {
  return [
    {
      ...orderColumn(
        "loading",
        t("factory-sales.loading3"),
        "text-loading-number",
        "font-mono text-sm text-muted-foreground",
        (order) => order.id
      ),
      className: (row) => `text-sm text-muted-foreground ${row.kind === "order" ? "font-mono" : ""}`,
      cell: (row) => (row.kind === "order" ? `#${row.order.id}` : "—"),
    },
    orderColumn(
      "proforma",
      t("factory-sales.proforma"),
      "text-proforma",
      "text-sm text-muted-foreground",
      (order) => order.proformaName || missing
    ),
    orderColumn("container", uiLabel("container"), "text-container", "font-mono text-sm", (order) => (
      <EditableShippingCell
        orderId={order.id}
        field="containerNumber"
        value={order.containerNumber}
        maxLength={100}
        onSave={onSaveShippingField}
      />
    )),
    orderColumn(
      "bookingInfo",
      t("factory-sales.bookingInfo"),
      "text-booking-info",
      "text-sm max-w-[180px]",
      (order) => (
        <EditableShippingCell
          orderId={order.id}
          field="bookingInfo"
          value={order.bookingInfo}
          maxLength={2000}
          onSave={onSaveShippingField}
        />
      )
    ),
    orderColumn("agent", t("factory-sales.agent"), "text-agent", "min-w-[170px]", (order) => (
      <LoadingAgentCell order={order} onSave={onSaveShippingField} />
    )),
    orderColumn("destination", uiLabel("destination"), "text-destination", "text-sm", (order) => (
      <EditableShippingCell
        orderId={order.id}
        field="destination"
        value={order.destination}
        maxLength={500}
        onSave={onSaveShippingField}
      />
    )),
    orderColumn("notes", uiLabel("notes"), "text-notes", "text-sm max-w-[200px]", (order) => (
      <EditableShippingCell
        orderId={order.id}
        field="containerNotes"
        value={order.containerNotes}
        maxLength={10000}
        multiline
        onSave={onSaveShippingField}
      />
    )),
  ];
}

function statusColumns({ formatDisplayDate, getStatusBadge }: InvoiceColumnContext): InvoiceColumn[] {
  return [
    orderColumn("date", uiLabel("date"), "text-order-date", "font-mono text-sm", (order) => {
      const date = getFactoryInvoiceDate(order);
      return date ? formatDisplayDate(date) : "-";
    }),
    orderColumn("status", uiLabel("status"), null, undefined, (order) => getStatusBadge(order.status)),
  ];
}

export function invoiceColumns(context: InvoiceColumnContext): DataTableColumnInput<InvoiceTableRow>[] {
  const optional = [
    ...shippingColumns(context),
    ...statusColumns(context),
    ...progressColumns(context),
    ...totalColumns(context),
  ].filter((column) => context.isColumnVisible(column.id as InvoiceColumnKey));
  return [
    ...customerColumns(context.t),
    ...optional,
    {
      id: "actions",
      header: uiLabel("actions"),
      width: "120px",
      phone: "actions",
      cell: (row) => row.kind === "order" && <InvoiceOrderActions {...context} order={row.order} />,
    },
  ];
}

/** A row's look, its click (open the order, or fold the customer) and dragging. */
export function invoiceRowProps(row: InvoiceTableRow) {
  const { reorder } = row;
  const moving = `${reorder?.isDropTarget ? "border-t-2 border-primary" : ""} ${reorder?.isDragging ? "opacity-40" : ""}`;
  const drag = reorder && {
    draggable: true,
    onDragStart: reorder.onDragStart,
    onDragOver: reorder.onDragOver,
    onDrop: reorder.onDrop,
    onDragEnd: reorder.onDragEnd,
  };
  if (row.kind === "group")
    return {
      ...drag,
      className: `bg-brand/[0.055] font-medium hover:bg-brand/90/[0.09]/[0.08] ${moving}`,
      "data-testid": `row-group-${row.group.customerId}`,
    };
  return {
    ...drag,
    className: `transition-colors hover:bg-brand/[0.04]/[0.06] ${row.order.isHidden ? "opacity-50" : ""} ${moving}`,
    "data-testid": `row-order-${row.order.id}`,
  };
}
