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

export function FactoryInvoicesSection({
  colCount,
  flatOrders,
  customerGroups,
  dragIdxRef,
  dropIdx,
  expandedCustomers,
  handleDragEnd,
  handleDragOver,
  handleDragStart,
  handleDrop,
  moveGroup,
  isColumnVisible,
  orderRowContext,
  orderedCustomerGroups,
  toggleCustomer,
}: Pick<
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
> & { flatOrders?: readonly CustomerOrder[] }) {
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
              Customer
            </TableHead>
            {isColumnVisible("loading") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Loading #
              </TableHead>
            )}
            {isColumnVisible("proforma") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Proforma
              </TableHead>
            )}
            {isColumnVisible("container") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Container
              </TableHead>
            )}
            {isColumnVisible("bookingInfo") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Booking Info
              </TableHead>
            )}
            {isColumnVisible("agent") && <TableHead className={HEAD_CLASS}>Agent</TableHead>}
            {isColumnVisible("destination") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Destination
              </TableHead>
            )}
            {isColumnVisible("notes") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Notes
              </TableHead>
            )}
            {isColumnVisible("date") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Date
              </TableHead>
            )}
            {isColumnVisible("status") && (
              <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Status
              </TableHead>
            )}
            {isColumnVisible("bales") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Bales
              </TableHead>
            )}
            {isColumnVisible("weight") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Weight
              </TableHead>
            )}
            {isColumnVisible("remaining") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Remaining
              </TableHead>
            )}
            {isColumnVisible("extras") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Extras
              </TableHead>
            )}
            {isColumnVisible("total") && (
              <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Total
              </TableHead>
            )}
            <TableHead className="w-[120px] text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(flatOrders ? flatOrders.length : customerGroups.length) === 0
            ? renderTextNoOrders(colCount, flatOrders)
            : flatOrders
              ? flatOrders.map((order) => (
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
                    {...orderRowContext}
                  />
                ))
              : orderedCustomerGroups.map((group, groupIdx) => {
                  const isSingle = group.orders.length === 1;
                  const isExpanded = expandedCustomers.has(group.customerId);
                  const isDragging = dragIdxRef.current === groupIdx;
                  const isDropTarget =
                    dropIdx === groupIdx && dragIdxRef.current !== null && dragIdxRef.current !== groupIdx;
                  const onMoveUp = groupIdx > 0 ? () => moveGroup(groupIdx, groupIdx - 1) : undefined;
                  const onMoveDown =
                    groupIdx < orderedCustomerGroups.length - 1 ? () => moveGroup(groupIdx, groupIdx + 1) : undefined;

                  if (isSingle) {
                    return (
                      <InvoiceOrderRow
                        key={group.orders[0].id}
                        order={group.orders[0]}
                        indented={false}
                        isDropTarget={isDropTarget}
                        isDragging={isDragging}
                        onDragStart={() => handleDragStart(groupIdx)}
                        onDragOver={(e) => handleDragOver(e, groupIdx)}
                        onDrop={() => handleDrop(groupIdx)}
                        onDragEnd={handleDragEnd}
                        onMoveUp={onMoveUp}
                        onMoveDown={onMoveDown}
                        {...orderRowContext}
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
                      onToggleExpand={toggleCustomer}
                      onDragStart={() => handleDragStart(groupIdx)}
                      onDragOver={(e) => handleDragOver(e, groupIdx)}
                      onDrop={() => handleDrop(groupIdx)}
                      onDragEnd={handleDragEnd}
                      onMoveUp={onMoveUp}
                      onMoveDown={onMoveDown}
                      {...orderRowContext}
                    />
                  );
                })}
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
