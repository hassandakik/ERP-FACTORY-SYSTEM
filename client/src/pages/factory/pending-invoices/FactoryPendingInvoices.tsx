import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Button } from "@/components/ui/button";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClipboardCheck, Eye, Package, Trash2, FileText, FileSpreadsheet, Container } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { exportFileName } from "@/lib/exportFile";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState } from "@/components/ui/page-state";
import { InvoiceSummaryBar } from "@/components/InvoiceSummaryBar";
import { useFactoryPendingInvoicesState } from "./useFactoryPendingInvoicesState";
import { StopRowActivation } from "@/components/StopRowActivation";
import { formatNumber } from "@/lib/format/numbers";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export default function FactoryPendingInvoices() {
  const {
    navigate,
    formatDisplayDate,
    statusFilter,
    setStatusFilter,
    downloadExport,
    isAdmin,
    refetchPending,
    refetchVerified,
    refetchFinalized,
    deleteMutation,
    allOrders,
    isLoading,
    hasLoadError,
    filteredOrders,
    columnRules,
    listComplete,
    getStatusBadge,
    filters,
  } = useFactoryPendingInvoicesState();

  return (
    <div className="flex flex-col h-full p-3 sm:p-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
        <div>
          <PageHeader
            title="Pending &amp; Finalized Invoices"
            subtitle="Orders awaiting or completed verification"
            icon={<ClipboardCheck className="h-5 w-5" />}
          />
        </div>
        <ToggleGroup aria-label="Invoice status filters" data-testid="filter-tabs">
          {filters.map((f) => (
            <ToggleGroupItem
              pressed={statusFilter === f.key}
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              data-testid={`button-filter-${f.key.toLowerCase()}`}
            >
              {f.label} ({f.count})
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {renderIncompleteListWarning(isLoading, hasLoadError, listComplete)}
      {!isLoading && !hasLoadError && allOrders.length > 0 && <InvoiceSummaryBar orders={allOrders} />}
      {!isLoading && !hasLoadError && columnRules.controls}

      {isLoading ? (
        <InvoiceListSkeleton />
      ) : hasLoadError ? (
        <ErrorState
          title="Invoices could not be loaded"
          description="Some invoice statuses could not be retrieved. Retry to see a complete list."
          actionLabel="Try again"
          onAction={() => {
            void refetchPending();
            void refetchVerified();
            void refetchFinalized();
          }}
        />
      ) : (
        <Card className="table-responsive">
          <Table mobileLayout="cards">
            <PendingInvoiceTableHead />
            <TableBody>
              {filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={10}
                    className="text-center text-muted-foreground py-8"
                    data-testid="text-no-orders"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <Package className="h-10 w-10 opacity-40" />
                      <p>{columnRules.active ? "No invoices match the column filters" : "No invoices found"}</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredOrders.map((order) => (
                  <TableRow
                    key={order.id}
                    className="cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    tabIndex={0}
                    aria-label={`Open invoice ${order.invoiceNumber || order.id} for ${order.customerName}`}
                    onClick={(event) => {
                      // Do not hijack action buttons, including the confirm trigger.
                      if ((event.target as HTMLElement).closest("button, a, [role=button]")) return;
                      navigate(`/factory/sales/pending-invoices/${order.id}/verify`);
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        navigate(`/factory/sales/pending-invoices/${order.id}/verify`);
                      }
                    }}
                    data-testid={`row-order-${order.id}`}
                  >
                    <TableCell className="font-mono" data-testid={`text-order-number-${order.id}`}>
                      {order.invoiceNumber || `#${order.id}`}
                    </TableCell>
                    <TableCell data-testid={`text-customer-name-${order.id}`}>{order.customerName}</TableCell>
                    <TableCell className="text-sm text-muted-foreground" data-testid={`text-proforma-${order.id}`}>
                      {order.proformaName || <span className="text-muted-foreground/50">—</span>}
                    </TableCell>
                    <TableCell className="font-mono text-sm" data-testid={`text-container-${order.id}`}>
                      {order.containerNumber || <span className="text-muted-foreground/50">—</span>}
                    </TableCell>
                    <TableCell
                      className="text-sm max-w-[200px] truncate"
                      data-testid={`text-notes-${order.id}`}
                      title={order.containerNotes ?? undefined}
                    >
                      {order.containerNotes || <span className="text-muted-foreground/50">—</span>}
                    </TableCell>
                    <TableCell className="font-mono text-sm" data-testid={`text-order-date-${order.id}`}>
                      {order.orderDate ? formatDisplayDate(order.orderDate) : "-"}
                    </TableCell>
                    <TableCell className="text-end font-mono" data-testid={`text-total-bales-${order.id}`}>
                      {order.totalQtyBales ?? "-"}
                    </TableCell>
                    <TableCell
                      className="text-end font-mono font-semibold"
                      data-testid={`text-grand-total-${order.id}`}
                    >
                      {formatNumber(parseFloat(order.grandTotal || "0"), {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                    <TableCell data-testid={`text-status-${order.id}`}>{getStatusBadge(order.status)}</TableCell>
                    <TableCell>
                      <StopRowActivation className="flex flex-wrap items-center gap-1">
                        {["PENDING_VERIFICATION", "VERIFIED", "FINALIZED"].includes(order.status) && (
                          <FactoryDocumentCompareButton kind="invoice" id={order.id} />
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => navigate(`/factory/sales/pending-invoices/${order.id}/verify`)}
                          aria-label={`Review invoice ${order.invoiceNumber || order.id}`}
                          data-testid={`button-review-order-${order.id}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Export PDF"
                          aria-label={`Export PDF for invoice ${order.invoiceNumber || order.id}`}
                          onClick={() => window.open(`/api/factory/customer-orders/${order.id}/export-pdf`, "_blank")}
                          data-testid={`button-download-pdf-${order.id}`}
                        >
                          <FileText className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Export Excel"
                          aria-label={`Export Excel for invoice ${order.invoiceNumber || order.id}`}
                          onClick={() =>
                            void downloadExport(
                              `/api/factory/customer-orders/${order.id}/export/excel`,
                              exportFileName(`invoice ${order.invoiceNumber || order.id}`, "xlsx")
                            )
                          }
                          data-testid={`button-export-order-${order.id}`}
                        >
                          <FileSpreadsheet className="h-4 w-4" />
                        </Button>
                        {renderAdminExport(isAdmin, order, downloadExport)}
                        <ConfirmDialog
                          title="Delete Invoice"
                          tone="destructive"
                          description={`This will permanently delete invoice ${order.invoiceNumber || `#${order.id}`} for ${order.customerName}. Any bales assigned to this order will be returned to stock. This cannot be undone.`}
                          confirmText="Delete"
                          confirmButtonTestId={`button-confirm-delete-${order.id}`}
                          cancelButtonTestId={`button-cancel-delete-${order.id}`}
                          loading={deleteMutation.isPending}
                          onConfirm={async () => {
                            await deleteMutation.mutateAsync(order.id);
                          }}
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete invoice ${order.invoiceNumber || order.id}`}
                              data-testid={`button-delete-order-${order.id}`}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          }
                        />
                      </StopRowActivation>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

function InvoiceListSkeleton() {
  return (
    <div className="space-y-3">
      {[...Array(5)].map((_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

function PendingInvoiceTableHead() {
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>Order #</TableHead>
        <TableHead>{uiLabel("customer")}</TableHead>
        <TableHead>Proforma</TableHead>
        <TableHead>{uiLabel("container")}</TableHead>
        <TableHead>{uiLabel("notes")}</TableHead>
        <TableHead>{uiLabel("date")}</TableHead>
        <TableHead className="text-end">{uiLabel("bales")}</TableHead>
        <TableHead className="text-end">{uiLabel("total")}</TableHead>
        <TableHead>{uiLabel("status")}</TableHead>
        <TableHead className="w-[100px]">{uiLabel("actions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function renderIncompleteListWarning(isLoading: boolean, hasLoadError: boolean, listComplete: boolean) {
  return (
    !isLoading &&
    !hasLoadError &&
    !listComplete && (
      <p className="mb-3 text-sm text-warning-soft-foreground" role="status">
        The complete invoice list could not be confirmed. Totals cover loaded orders only; column filters are disabled.
      </p>
    )
  );
}

function renderAdminExport(
  isAdmin: boolean,
  order: { id: number; invoiceNumber?: string | null },
  downloadExport: (url: string, fileName: string) => Promise<void>
) {
  return (
    isAdmin && (
      <Button
        variant="ghost"
        size="icon"
        title="Export Excel (Loading Status + Bale Refs)"
        aria-label={`Export Excel (Loading Status) for invoice ${order.invoiceNumber || order.id}`}
        onClick={() =>
          void downloadExport(
            `/api/factory/customer-orders/${order.id}/loading-status-export`,
            exportFileName(`loading status ${order.invoiceNumber || order.id}`, "xlsx")
          )
        }
        data-testid={`button-loading-status-${order.id}`}
      >
        <Container className="h-4 w-4" />
      </Button>
    )
  );
}
