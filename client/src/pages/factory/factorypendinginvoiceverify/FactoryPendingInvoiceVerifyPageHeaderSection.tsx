import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./FactoryPendingInvoiceVerify.tsx to keep that module under the source-size cap.
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api/request";
import { API } from "@/lib/api/endpoints";
import { Button } from "@/components/ui/button";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChevronDown,
  DollarSign,
  FileSpreadsheet,
  FileText,
  GitCompare,
  RefreshCw,
  RotateCcw,
  Truck,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useFactoryPendingInvoiceVerifyState } from "./useFactoryPendingInvoiceVerifyState";
export { useFactoryPendingInvoiceVerifyState } from "./useFactoryPendingInvoiceVerifyState";

type OrderDispatchList = { dispatches: Array<{ id: number | string; status: string }> };

export function FactoryPendingInvoiceVerifyPageHeaderSection({
  applyProformaMutation,
  applySellingPricesMutation,
  canChange,
  handleExportExcel,
  handleExportExcelNoCharges,
  handleExportLoadingStatus,
  handleExportPdf,
  handleExportPdfNoCharges,
  isAdminOrOwner,
  isLoadingStatus,
  isVerified,
  navigate,
  orderId,
  returnToLoadingMutation,
  setSelectedProformaId,
  setShowProformaDialog,
  setShowReturnDialog,
  setShowViewProformaDialog,
}: Pick<
  ReturnType<typeof useFactoryPendingInvoiceVerifyState>,
  | "applyProformaMutation"
  | "applyProductionPricesMutation"
  | "applySellingPricesMutation"
  | "canChange"
  | "handleExportExcel"
  | "handleExportExcelNoCharges"
  | "handleExportLoadingStatus"
  | "handleExportPdf"
  | "handleExportPdfNoCharges"
  | "isAdminOrOwner"
  | "isLoadingStatus"
  | "isVerified"
  | "navigate"
  | "orderId"
  | "returnToLoadingMutation"
  | "setSelectedProformaId"
  | "setShowProformaDialog"
  | "setShowReturnDialog"
  | "setShowViewProformaDialog"
>) {
  const tripCount = useDispatchTripCount(orderId);
  const pricingBusy = applySellingPricesMutation.isPending || applyProformaMutation.isPending;
  const pricingActions = (
    <>
      {(isVerified || isLoadingStatus) && isAdminOrOwner && canChange && (
        <>
          <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">Pricing</DropdownMenuLabel>

          <DropdownMenuItem
            onClick={() => applySellingPricesMutation.mutate()}
            disabled={pricingBusy}
            data-testid="menu-apply-selling-prices"
          >
            <RefreshCw className={`h-4 w-4 ${applySellingPricesMutation.isPending ? "animate-spin" : ""}`} />
            Apply Selling Prices
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => applyProformaMutation.mutate("saved-agreed")}
            disabled={pricingBusy}
            data-testid="menu-apply-saved-agreed-prices"
          >
            <DollarSign className="h-4 w-4" />
            Apply Saved Agreed Prices
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setSelectedProformaId("");
              setShowProformaDialog(true);
            }}
            disabled={pricingBusy}
            data-testid="menu-apply-proforma-prices"
          >
            <DollarSign className="h-4 w-4" />
            Apply Proforma Prices
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
    </>
  );
  return (
    <PageHeader
      title={`Verify Order #${orderId}`}
      subtitle="Review loaded bales against proforma"
      backTarget="/factory/invoicing?tab=invoices"
    >
      <div className="flex flex-wrap items-center gap-2">
        <FactoryDocumentCompareButton kind="invoice" id={Number(orderId)} />
        <OrderTripsButton tripCount={tripCount} orderId={orderId} navigate={navigate} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5" data-testid="button-verification-actions">
              Actions
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {isVerified ? (
              <>
                <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">View</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => navigate(`/factory/sales/pending-invoices/${orderId}/verify`)}
                  data-testid="menu-proforma-vs-loaded"
                >
                  <GitCompare className="h-4 w-4" />
                  Proforma vs Loaded
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowViewProformaDialog(true)} data-testid="menu-view-proforma">
                  <FileText className="h-4 w-4" />
                  View Proforma
                </DropdownMenuItem>
                <DropdownMenuSeparator />

                {pricingActions}

                <InvoiceVerificationExportActions
                  handleExportExcel={handleExportExcel}
                  handleExportExcelNoCharges={handleExportExcelNoCharges}
                  handleExportPdf={handleExportPdf}
                  handleExportPdfNoCharges={handleExportPdfNoCharges}
                  isAdminOrOwner={isAdminOrOwner}
                  handleExportLoadingStatus={handleExportLoadingStatus}
                />

                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => setShowReturnDialog(true)}
                  disabled={returnToLoadingMutation.isPending || !canChange}
                  data-testid="menu-return-to-loading"
                >
                  <RotateCcw className="h-4 w-4" />
                  Return to Loading
                </DropdownMenuItem>
              </>
            ) : (
              <>
                {pricingActions}
                <DropdownMenuItem
                  onClick={() => setShowReturnDialog(true)}
                  disabled={returnToLoadingMutation.isPending || !canChange}
                  data-testid="menu-return-to-loading"
                >
                  <RotateCcw className="me-2 h-4 w-4" />
                  Return to Loading
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowViewProformaDialog(true)} data-testid="menu-view-proforma">
                  <FileText className="me-2 h-4 w-4" />
                  View Proforma
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {isLoadingStatus && (
          <Badge variant="info" data-testid="badge-order-status">
            Loading
          </Badge>
        )}
        {isVerified && (
          <Badge
            variant="outline"
            className="bg-success-soft text-success-soft-foreground border-success-soft-border"
            data-testid="badge-order-status"
          >
            Verified
          </Badge>
        )}
      </div>
    </PageHeader>
  );
}

function useDispatchTripCount(orderId: ReturnType<typeof useFactoryPendingInvoiceVerifyState>["orderId"]) {
  const dispatchListPath = `${API.factory.customerOrders.path}/${orderId}/loading-dispatches`;
  const dispatches = useQuery<OrderDispatchList>({
    queryKey: ["factory-order-dispatch-list", orderId],
    queryFn: ({ signal }) => apiGet<OrderDispatchList>(dispatchListPath, { signal, cache: "no-store" }),
    enabled: Number.isSafeInteger(Number(orderId)) && Number(orderId) > 0,
    staleTime: 20_000,
  });
  return dispatches.data?.dispatches?.length ?? 0;
}

function OrderTripsButton({
  tripCount,
  orderId,
  navigate,
}: Pick<ReturnType<typeof useFactoryPendingInvoiceVerifyState>, "orderId" | "navigate"> & { tripCount: number }) {
  return (
    <>
      {" "}
      {tripCount > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => navigate(`/factory/sales/loading/dispatch/${orderId}`)}
          data-testid="button-view-order-trips"
          aria-label={`View ${tripCount} dispatch trips for order ${orderId}`}
        >
          <Truck className="h-4 w-4" />
          Trips
          <Badge variant="secondary" className="ms-1 px-1.5 py-0 text-xs">
            {tripCount}
          </Badge>
        </Button>
      )}
    </>
  );
}

function InvoiceVerificationExportActions({
  handleExportExcel,
  handleExportExcelNoCharges,
  handleExportPdf,
  handleExportPdfNoCharges,
  isAdminOrOwner,
  handleExportLoadingStatus,
}: Pick<
  ReturnType<typeof useFactoryPendingInvoiceVerifyState>,
  | "handleExportExcel"
  | "handleExportExcelNoCharges"
  | "handleExportPdf"
  | "handleExportPdfNoCharges"
  | "isAdminOrOwner"
  | "handleExportLoadingStatus"
>) {
  return (
    <>
      <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">{uiLabel("export")}</DropdownMenuLabel>
      <DropdownMenuItem onClick={handleExportExcel} data-testid="menu-export-excel">
        <FileSpreadsheet className="h-4 w-4" />
        Export Excel
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleExportExcelNoCharges} data-testid="menu-export-excel-no-charges">
        <FileSpreadsheet className="h-4 w-4" />
        Export Excel (No Charges)
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleExportPdf} data-testid="menu-export-pdf">
        <FileText className="h-4 w-4" />
        Export PDF
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleExportPdfNoCharges} data-testid="menu-export-pdf-no-charges">
        <FileText className="h-4 w-4" />
        Export PDF (No Charges)
      </DropdownMenuItem>
      {isAdminOrOwner && (
        <DropdownMenuItem onClick={handleExportLoadingStatus} data-testid="menu-export-loading-status">
          <FileSpreadsheet className="h-4 w-4" />
          Export Excel (Loading Status)
        </DropdownMenuItem>
      )}
    </>
  );
}
