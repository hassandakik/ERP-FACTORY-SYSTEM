import type { CustomerOrder } from "@/pages/factory/pending-invoices/useFactoryPendingInvoicesState";
import type { DataTableColumn } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Button } from "@/components/ui/button";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable } from "@/components/ui/data-table";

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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

const ORDER_NUMBER_TO_NOTES_COLUMNS: DataTableColumn<CustomerOrder>[] = [
  {
    id: "orderNumber",
    header: <FactorySalesMessage k="factory-sales.order2" />,
    className: "font-mono",
    cellProps: (order) => ({ "data-testid": `text-order-number-${order.id}` }),
    cell: (order) => order.invoiceNumber || `#${order.id}`,
  },
  {
    id: "customer",
    header: uiLabel("customer"),
    cellProps: (order) => ({ "data-testid": `text-customer-name-${order.id}` }),
    cell: (order) => order.customerName,
  },
  {
    id: "proforma",
    header: <FactorySalesMessage k="factory-sales.proforma" />,
    className: "text-sm text-muted-foreground",
    cellProps: (order) => ({ "data-testid": `text-proforma-${order.id}` }),
    cell: (order) => order.proformaName || <span className="text-muted-foreground/50">—</span>,
  },
  {
    id: "container",
    header: uiLabel("container"),
    className: "font-mono text-sm",
    cellProps: (order) => ({ "data-testid": `text-container-${order.id}` }),
    cell: (order) => order.containerNumber || <span className="text-muted-foreground/50">—</span>,
  },
  {
    id: "notes",
    header: uiLabel("notes"),
    className: "text-sm max-w-[200px] truncate",
    cellProps: (order) => ({
      "data-testid": `text-notes-${order.id}`,
      title: order.containerNotes ?? undefined,
    }),
    cell: (order) => order.containerNotes || <span className="text-muted-foreground/50">—</span>,
  },
];

const BALES_TO_TOTAL_COLUMNS: DataTableColumn<CustomerOrder>[] = [
  {
    id: "bales",
    header: uiLabel("bales"),
    numeric: true,
    className: "font-mono",
    cellProps: (order) => ({ "data-testid": `text-total-bales-${order.id}` }),
    cell: (order) => order.totalQtyBales ?? "-",
  },
  {
    id: "total",
    header: uiLabel("total"),
    numeric: true,
    className: "font-mono font-semibold",
    cellProps: (order) => ({ "data-testid": `text-grand-total-${order.id}` }),
    cell: (order) =>
      formatNumber(parseFloat(order.grandTotal || "0"), {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }),
  },
];

export default function FactoryPendingInvoices() {
  const { t } = useModuleTranslation(factorySalesCatalog);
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
            title={t("factory-sales.pendingFinalizedInvoices")}
            subtitle={t("factory-sales.ordersAwaitingOrCompleted")}
            icon={<ClipboardCheck className="h-5 w-5" />}
          />
        </div>
        <ToggleGroup aria-label={t("factory-sales.invoiceStatusFilters")} data-testid="filter-tabs">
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
          title={t("factory-sales.invoicesCouldNotBe")}
          description={t("factory-sales.someInvoiceStatusesCould")}
          actionLabel={t("factory-sales.tryAgain2")}
          onAction={() => {
            void refetchPending();
            void refetchVerified();
            void refetchFinalized();
          }}
        />
      ) : (
        <Card className="table-responsive">
          <DataTable
            columns={[
              ...ORDER_NUMBER_TO_NOTES_COLUMNS,
              {
                id: "date",
                header: uiLabel("date"),
                className: "font-mono text-sm",
                cellProps: (order) => ({ "data-testid": `text-order-date-${order.id}` }),
                cell: (order) => (order.orderDate ? formatDisplayDate(order.orderDate) : "-"),
              },
              ...BALES_TO_TOTAL_COLUMNS,
              {
                id: "status",
                header: uiLabel("status"),
                cellProps: (order) => ({ "data-testid": `text-status-${order.id}` }),
                cell: (order) => getStatusBadge(order.status),
              },
              {
                id: "actions",
                header: uiLabel("actions"),
                headerClassName: "w-[100px]",
                cell: (order) => (
                  <StopRowActivation className="flex flex-wrap items-center gap-1">
                    {["PENDING_VERIFICATION", "VERIFIED", "FINALIZED"].includes(order.status) && (
                      <FactoryDocumentCompareButton kind="invoice" id={order.id} />
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => navigate(`/factory/sales/pending-invoices/${order.id}/verify`)}
                      aria-label={t("factory-sales.reviewInvoice", {
                        invoiceNumber: String(order.invoiceNumber || order.id),
                      })}
                      data-testid={`button-review-order-${order.id}`}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title={t("factory-sales.exportPdf")}
                      aria-label={t("factory-sales.exportPdfForInvoice", {
                        invoiceNumber: String(order.invoiceNumber || order.id),
                      })}
                      onClick={() => window.open(`/api/factory/customer-orders/${order.id}/export-pdf`, "_blank")}
                      data-testid={`button-download-pdf-${order.id}`}
                    >
                      <FileText className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title={t("factory-sales.exportExcel")}
                      aria-label={t("factory-sales.exportExcelForInvoice", {
                        invoiceNumber: String(order.invoiceNumber || order.id),
                      })}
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
                      title={t("factory-sales.deleteInvoice")}
                      tone="destructive"
                      description={t("factory-sales.thisWillPermanentlyDelete2", {
                        invoiceNumber: String(order.invoiceNumber || `#${order.id}`),
                        customerName: String(order.customerName),
                      })}
                      confirmText={t("factory-sales.delete")}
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
                          aria-label={t("factory-sales.deleteInvoice2", {
                            invoiceNumber: String(order.invoiceNumber || order.id),
                          })}
                          data-testid={`button-delete-order-${order.id}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      }
                    />
                  </StopRowActivation>
                ),
              },
            ]}
            rows={filteredOrders}
            rowKey={(order) => order.id}
            emptyMessage={
              <span data-testid="text-no-orders">
                {
                  <div className="flex flex-col items-center gap-2">
                    <Package className="h-10 w-10 opacity-40" />
                    <p>
                      {columnRules.active ? t("factory-sales.noInvoicesMatchThe") : t("factory-sales.noInvoicesFound")}
                    </p>
                  </div>
                }
              </span>
            }
            rowProps={(order) => ({
              className:
                "cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              tabIndex: 0,
              "aria-label": t("factory-sales.openInvoiceFor", {
                invoiceNumber: String(order.invoiceNumber || order.id),
                customerName: String(order.customerName),
              }),
              onClick: (event) => {
                // Do not hijack action buttons, including the confirm trigger.
                if ((event.target as HTMLElement).closest("button, a, [role=button]")) return;
                navigate(`/factory/sales/pending-invoices/${order.id}/verify`);
              },
              onKeyDown: (event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  navigate(`/factory/sales/pending-invoices/${order.id}/verify`);
                }
              },
              "data-testid": `row-order-${order.id}`,
            })}
          />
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

function renderIncompleteListWarning(isLoading: boolean, hasLoadError: boolean, listComplete: boolean) {
  return (
    !isLoading &&
    !hasLoadError &&
    !listComplete && (
      <p className="mb-3 text-sm text-warning-soft-foreground" role="status">
        <FactorySalesMessage k="factory-sales.theCompleteInvoiceList" />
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
        title={factorySalesText("factory-sales.exportExcelLoadingStatus2")}
        aria-label={factorySalesText("factory-sales.exportExcelLoadingStatus3", {
          invoiceNumber: String(order.invoiceNumber || order.id),
        })}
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
