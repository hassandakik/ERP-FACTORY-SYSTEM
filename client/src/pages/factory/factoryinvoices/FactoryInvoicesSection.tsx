// Extracted from ./FactoryInvoices.tsx to keep that module under the source-size cap.
import { Package } from "lucide-react";
import type { CustomerOrder } from "./types";
import { useFactoryInvoicesState } from "./useFactoryInvoicesState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { DataTable } from "@/components/ui/data-table";
import { invoiceColumns, invoiceRowProps, type InvoiceReorder, type InvoiceTableRow } from "./invoiceColumns";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
export { useFactoryInvoicesState } from "./useFactoryInvoicesState";

type FactoryInvoicesSectionProps = Pick<
  ReturnType<typeof useFactoryInvoicesState>,
  | "dragIdxRef"
  | "dropIdx"
  | "expandedCustomers"
  | "handleDragEnd"
  | "handleDragOver"
  | "handleDragStart"
  | "handleDrop"
  | "moveGroup"
  | "orderRowContext"
  | "orderedCustomerGroups"
  | "toggleCustomer"
> & { flatOrders?: readonly CustomerOrder[] };

export function FactoryInvoicesSection(props: FactoryInvoicesSectionProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  const rows = props.flatOrders
    ? props.flatOrders.map((order): InvoiceTableRow => ({ kind: "order", order, indented: false }))
    : groupedRows(props);
  return (
    <DataTable
      columns={invoiceColumns({ ...props.orderRowContext, recordChanges, t })}
      rows={rows}
      rowKey={(row) => (row.kind === "group" ? `group-${row.group.customerId}` : row.order.id)}
      onRowClick={(row) =>
        row.kind === "group" ? props.toggleCustomer(row.group.customerId) : props.orderRowContext.onRowClick(row.order)
      }
      rowProps={invoiceRowProps}
      emptyMessage={
        <div className="flex flex-col items-center gap-2" data-testid="text-no-orders">
          <Package className="h-10 w-10 opacity-40" />
          <p>{props.flatOrders ? t("factory-sales.noInvoicesMatchThe") : t("factory-sales.noInvoicesFound")}</p>
        </div>
      }
      className="text-xs [&_td]:px-2.5 [&_td]:py-2 [&_th]:h-10 [&_th]:px-2.5 [&_th]:py-2"
      wrapperClassName="rounded-none border-0"
    />
  );
}

/** Customers in their own order: a single loading as one row, several as a summary that opens. */
function groupedRows(props: FactoryInvoicesSectionProps): InvoiceTableRow[] {
  const { orderedCustomerGroups: groups, dragIdxRef, dropIdx, moveGroup } = props;
  return groups.flatMap((group, groupIdx): InvoiceTableRow[] => {
    const dragged = dragIdxRef.current;
    const reorder: InvoiceReorder = {
      isDragging: dragged === groupIdx,
      isDropTarget: dropIdx === groupIdx && dragged !== null && dragged !== groupIdx,
      onDragStart: () => props.handleDragStart(groupIdx),
      onDragOver: (e) => props.handleDragOver(e, groupIdx),
      onDrop: () => props.handleDrop(groupIdx),
      onDragEnd: props.handleDragEnd,
      onMoveUp: groupIdx > 0 ? () => moveGroup(groupIdx, groupIdx - 1) : undefined,
      onMoveDown: groupIdx < groups.length - 1 ? () => moveGroup(groupIdx, groupIdx + 1) : undefined,
    };
    if (group.orders.length === 1) return [{ kind: "order", order: group.orders[0], indented: false, reorder }];
    const isExpanded = props.expandedCustomers.has(group.customerId);
    return [
      { kind: "group", group, isExpanded, reorder },
      ...(isExpanded ? group.orders.map((order): InvoiceTableRow => ({ kind: "order", order, indented: true })) : []),
    ];
  });
}
