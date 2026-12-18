import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./FactoryInvoices.tsx to keep that module under the source-size cap.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Package } from "lucide-react";
import { InvoiceGroupRow } from "./InvoiceGroupRow";
import { InvoiceOrderRow } from "./InvoiceOrderRow";
import type { CustomerOrder } from "./types";
import { useFactoryInvoicesState } from "./useFactoryInvoicesState";
export { useFactoryInvoicesState } from "./useFactoryInvoicesState";

const HEAD_CLASS = "text-xs font-semibold text-muted-foreground uppercase tracking-wide";

/** Header of the drag-handle column, named for screen readers. */
function DragHandleHead() {
  return (
    <TableHead className="w-7 px-1">
      <span className="sr-only">Drag to reorder</span>
    </TableHead>
  );
}

export function FactoryInvoicesSection(
  props: Pick<
    ReturnType<typeof useFactoryInvoicesState>,
    | "colCount"
    | "customerGroups"
    | "dragIdxRef"
    | "dropIdx"
    | "expandedCustomers"
    | "handleDragEnd"
    | "handleDragOver"
    | "handleDragStart"
    | "handleDrop"
    | "moveGroup"
    | "isColumnVisible"
    | "orderRowContext"
    | "orderedCustomerGroups"
    | "toggleCustomer"
  > & { flatOrders?: readonly CustomerOrder[] }
) {
  const renderInvoiceOrderRow = () => (props.flatOrders ? props.flatOrders.length : props.customerGroups.length) === 0
            ? renderTextNoOrders(props.colCount, props.flatOrders)
            : props.flatOrders
              ? props.flatOrders.map((order) => (
                  <InvoiceOrderRow
                    key={order.id}
                    order={order}
                    indented={false}
                    disableReorder
                    isDropTarget={false}
                    isDragging={false}
                    onDragStart={() => undefined}
                    onDragOver={() => undefined}
                    onDrop={() => undefined}
                    onDragEnd={() => undefined}
                    {...props.orderRowContext}
                  />
                ))
              : props.orderedCustomerGroups.map((group, groupIdx) => {
                  const isSingle = group.orders.length === 1;
                  const isExpanded = props.expandedCustomers.has(group.customerId);
                  const isDragging = props.dragIdxRef.current === groupIdx;
                  const isDropTarget =
                    props.dropIdx === groupIdx &&
                    props.dragIdxRef.current !== null &&
                    props.dragIdxRef.current !== groupIdx;
                  const onMoveUp = groupIdx > 0 ? () => props.moveGroup(groupIdx, groupIdx - 1) : undefined;
                  const onMoveDown =
                    groupIdx < props.orderedCustomerGroups.length - 1
                      ? () => props.moveGroup(groupIdx, groupIdx + 1)
                      : undefined;
                  if (isSingle) {
                    return (
                      <InvoiceOrderRow
                        key={group.orders[0].id}
                        order={group.orders[0]}
                        indented={false}
                        isDropTarget={isDropTarget}
                        isDragging={isDragging}
                        onDragStart={() => props.handleDragStart(groupIdx)}
                        onDragOver={(e) => props.handleDragOver(e, groupIdx)}
                        onDrop={() => props.handleDrop(groupIdx)}
                        onDragEnd={props.handleDragEnd}
                        onMoveUp={onMoveUp}
                        onMoveDown={onMoveDown}
                        {...props.orderRowContext}
                      />
                    );
                  }

                  return (
                    <InvoiceGroupRow
                      key={`group-${group.customerId}`}
                      group={group}
                      isExpanded={isExpanded}
                      isDropTarget={isDropTarget}
                      isDragging={isDragging}
                      onToggleExpand={props.toggleCustomer}
                      onDragStart={() => props.handleDragStart(groupIdx)}
                      onDragOver={(e) => props.handleDragOver(e, groupIdx)}
                      onDrop={() => props.handleDrop(groupIdx)}
                      onDragEnd={props.handleDragEnd}
                      onMoveUp={onMoveUp}
                      onMoveDown={onMoveDown}
                      {...props.orderRowContext}
                    />
                  );
                });
  return (
    <div className="overflow-x-auto">
      <Table
        mobileLayout="cards"
        data-mobile-card-density="compact"
        className="text-xs [&_td]:px-2.5 [&_td]:py-2 [&_th]:h-10 [&_th]:px-2.5 [&_th]:py-2"
      >
        <TableHeader>
          <TableRow className="border-b-2 border-border/60 bg-slate-100/80 hover:bg-slate-100/80 dark:bg-muted dark:hover:bg-muted">
            {/* Drag handle column */}
            <DragHandleHead />
            <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {uiLabel("customer")}
            </TableHead>
            {props.isColumnVisible("loading") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Loading #
              </TableHead>
            )}
            {props.isColumnVisible("proforma") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Proforma
              </TableHead>
            )}
            {props.isColumnVisible("container") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {uiLabel("container")}
              </TableHead>
            )}
            {props.isColumnVisible("bookingInfo") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Booking Info
              </TableHead>
            )}
            {props.isColumnVisible("agent") && <TableHead className={HEAD_CLASS}>Agent</TableHead>}
            {props.isColumnVisible("destination") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {uiLabel("destination")}
              </TableHead>
            )}
            {props.isColumnVisible("notes") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {uiLabel("notes")}
              </TableHead>
            )}
            {props.isColumnVisible("date") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {uiLabel("date")}
              </TableHead>
            )}
            {props.isColumnVisible("status") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {uiLabel("status")}
              </TableHead>
            )}
            {props.isColumnVisible("bales") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {uiLabel("bales")}
              </TableHead>
            )}
            {props.isColumnVisible("weight") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Weight
              </TableHead>
            )}
            {props.isColumnVisible("remaining") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Remaining
              </TableHead>
            )}
            {props.isColumnVisible("extras") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Extras
              </TableHead>
            )}
            {props.isColumnVisible("total") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {uiLabel("total")}
              </TableHead>
            )}
            <TableHead className="w-[120px] text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {uiLabel("actions")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {renderInvoiceOrderRow()}
        </TableBody>
      </Table>
    </div>
  );
}

function renderTextNoOrders(colCount: number, flatOrders: readonly CustomerOrder[] | undefined) {
  return (
    <TableRow>
      <TableCell colSpan={colCount} className="text-center text-muted-foreground py-8" data-testid="text-no-orders">
        <div className="flex flex-col items-center gap-2">
          <Package className="h-10 w-10 opacity-40" />
          <p>{flatOrders ? "No invoices match the column filters" : "No invoices found"}</p>
        </div>
      </TableCell>
    </TableRow>
  );
}
