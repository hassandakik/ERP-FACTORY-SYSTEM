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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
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
  const { t } = useModuleTranslation(factorySalesCatalog);
  const tripCount = useDispatchTripCount(orderId);
  const pricingBusy = applySellingPricesMutation.isPending || applyProformaMutation.isPending;
  const pricingActions = (
    <>
      {(isVerified || isLoadingStatus) && isAdminOrOwner && canChange && (
        <>
          <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
            {t("factory-sales.pricing")}
          </DropdownMenuLabel>

          <DropdownMenuItem
            onClick={() => applySellingPricesMutation.mutate()}
            disabled={pricingBusy}
            data-testid="menu-apply-selling-prices"
          >
            <RefreshCw className={`h-4 w-4 ${applySellingPricesMutation.isPending ? "animate-spin" : ""}`} />
            {t("factory-sales.applySellingPrices")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => applyProformaMutation.mutate("saved-agreed")}
            disabled={pricingBusy}
            data-testid="menu-apply-saved-agreed-prices"
          >
            <DollarSign className="h-4 w-4" />
            {t("factory-sales.applySavedAgreedPrices2")}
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
            {t("factory-sales.applyProformaPrices")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
    </>
  );
  return (
    <PageHeader
      title={t("factory-sales.verifyOrder", { orderId: String(orderId) })}
      subtitle={t("factory-sales.reviewLoadedBalesAgainst")}
      backTarget="/factory/invoicing?tab=invoices"
    >
      <div className="flex flex-wrap items-center gap-2">
        <FactoryDocumentCompareButton kind="invoice" id={Number(orderId)} />
        <OrderTripsButton tripCount={tripCount} orderId={orderId} navigate={navigate} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5" data-testid="button-verification-actions">
              {t("factory-sales.actions")}
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {isVerified ? (
              <>
                <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
                  {t("factory-sales.view")}
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => navigate(`/factory/sales/pending-invoices/${orderId}/verify`)}
                  data-testid="menu-proforma-vs-loaded"
                >
                  <GitCompare className="h-4 w-4" />
                  {t("factory-sales.proformaVsLoaded")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowViewProformaDialog(true)} data-testid="menu-view-proforma">
                  <FileText className="h-4 w-4" />
                  {t("factory-sales.viewProforma")}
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
                  {t("factory-sales.returnToLoading")}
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
                  {t("factory-sales.returnToLoading")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowViewProformaDialog(true)} data-testid="menu-view-proforma">
                  <FileText className="me-2 h-4 w-4" />
                  {t("factory-sales.viewProforma")}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {isLoadingStatus && (
          <Badge variant="info" data-testid="badge-order-status">
            {t("factory-sales.loading2")}
          </Badge>
        )}
        {isVerified && <VerifiedSection />}
      </div>
    </PageHeader>
  );
}

function VerifiedSection() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Badge
      variant="outline"
      className="bg-success-soft text-success-soft-foreground border-success-soft-border"
      data-testid="badge-order-status"
    >
      {t("factory-sales.verified")}
    </Badge>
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
  const { t } = useModuleTranslation(factorySalesCatalog);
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
          aria-label={t("factory-sales.viewDispatchTripsFor", {
            tripCount: String(tripCount),
            orderId: String(orderId),
          })}
        >
          <Truck className="h-4 w-4" />
          {t("factory-sales.trips")}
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
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <>
      <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">{uiLabel("export")}</DropdownMenuLabel>
      <DropdownMenuItem onClick={handleExportExcel} data-testid="menu-export-excel">
        <FileSpreadsheet className="h-4 w-4" />
        {t("factory-sales.exportExcel")}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleExportExcelNoCharges} data-testid="menu-export-excel-no-charges">
        <FileSpreadsheet className="h-4 w-4" />
        {t("factory-sales.exportExcelNoCharges")}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleExportPdf} data-testid="menu-export-pdf">
        <FileText className="h-4 w-4" />
        {t("factory-sales.exportPdf")}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleExportPdfNoCharges} data-testid="menu-export-pdf-no-charges">
        <FileText className="h-4 w-4" />
        {t("factory-sales.exportPdfNoCharges")}
      </DropdownMenuItem>
      {isAdminOrOwner && (
        <DropdownMenuItem onClick={handleExportLoadingStatus} data-testid="menu-export-loading-status">
          <FileSpreadsheet className="h-4 w-4" />
          {t("factory-sales.exportExcelLoadingStatus")}
        </DropdownMenuItem>
      )}
    </>
  );
}
