// Extracted from ./FactoryInvoiceDetail.tsx
import { Button } from "@/components/ui/button";
import { FinalizedContainerReferenceDialog } from "./FinalizedContainerReferenceDialog";
import {
  FileSpreadsheet,
  FileText,
  Trash2,
  ClipboardCheck,
  CheckCircle,
  RefreshCw,
  RotateCcw,
  ChevronDown,
  GitCompare,
  DollarSign,
  ScanLine,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { FactoryInvoiceDetailDialog1 } from "../factoryinvoicedetail/components/FactoryInvoiceDetailDialog1";
import { FactoryInvoiceDetailDialog2 } from "../factoryinvoicedetail/components/FactoryInvoiceDetailDialog2";
import type { OrderDetail } from "@/pages/factory/factoryinvoicedetail/types";
import type { useFactoryInvoiceDetailPageModel } from "./FactoryInvoiceDetailPageModel";
import type { deriveFactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, FactorySalesMessage } from "@/i18n/catalog/factory-sales";

export function FactoryInvoiceDetailHeader({
  order,
  m,
  v,
}: {
  order: OrderDetail;
  m: ReturnType<typeof useFactoryInvoiceDetailPageModel>;
  v: ReturnType<typeof deriveFactoryInvoiceView>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const renderEditControls = () =>
    m.isAdmin &&
    m.canChange &&
    (v.isFinalized || order.status !== "FINALIZED") &&
    order.status !== "CANCELLED" && <DropdownMenuSeparator />;
  const renderFinalizedActions = () =>
    v.isFinalized &&
    m.isAdmin &&
    m.canChange &&
    !order.dispatchBatchId &&
    order.containerNumber && <FinalizedContainerReferenceDialog key={order.id} order={order} />;
  const renderVerificationState = () =>
    (v.isPendingVerification || v.isVerifiedStatus || v.isLoadingStatus) && (
      <Button
        variant="outline"
        onClick={() => m.navigate(`/factory/sales/pending-invoices/${order.id}/verify`)}
        data-testid="button-go-to-verify"
      >
        {v.isPendingVerification ? (
          <>
            <ClipboardCheck className="me-2 h-4 w-4" />
            {t("factory-sales.viewVerification")}
          </>
        ) : v.isVerifiedStatus ? (
          <>
            <CheckCircle className="me-2 h-4 w-4" />
            {t("factory-sales.chargesFinalize")}
          </>
        ) : (
          <>
            <ClipboardCheck className="me-2 h-4 w-4" />
            {t("factory-sales.viewLoading")}
          </>
        )}
      </Button>
    );
  const renderAdminActions = () =>
    m.isAdmin &&
    m.canChange && (
      <>
        <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
          {t("factory-sales.pricing")}
        </DropdownMenuLabel>
        {(v.isVerifiedStatus || v.isFinalized) && (
          <DropdownMenuItem
            onClick={() => m.repriceMutation.mutate()}
            disabled={m.repriceMutation.isPending}
            data-testid="button-apply-prices"
          >
            <RefreshCw className={`h-4 w-4 ${m.repriceMutation.isPending ? "animate-spin" : ""}`} />
            {t("factory-sales.applySellingPrices")}
          </DropdownMenuItem>
        )}
        {order.status !== "CANCELLED" && (
          <DropdownMenuItem
            onClick={() => {
              m.setSelectedProformaId("");
              m.setShowProformaDialog(true);
            }}
            disabled={m.applyProformaMutation.isPending}
            data-testid="button-apply-proforma-prices"
          >
            <DollarSign className="h-4 w-4" />
            {t("factory-sales.applyProformaPrices")}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
      </>
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
      <CustomerSection order={order} />
      <div className="flex items-center gap-2 flex-wrap">
        {/* Primary context action */}
        {order.status === "DRAFT" && m.canChange && (
          <Button
            variant="outline"
            onClick={() => m.navigate(`/factory/sales/new?orderId=${order.id}`)}
            data-testid="button-continue-editing"
          >
            {t("factory-sales.continueEditing")}
          </Button>
        )}
        {renderVerificationState()}
        {v.isFinalized && m.canChange && (
          <Button
            onClick={() => m.navigate(`/factory/invoices/${order.id}/loading-scan`)}
            data-testid="button-scan-loading"
          >
            <ScanLine className="me-2 h-4 w-4" />
            {t("factory-sales.scanLoading")}
          </Button>
        )}

        {renderFinalizedActions()}

        {/* Actions dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" data-testid="button-actions-menu">
              {t("factory-sales.actions")}
              <ChevronDown className="ms-2 h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {m.isAdmin && (v.isLoadingStatus || v.isFinalized) && (
              <>
                <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
                  {t("factory-sales.view")}
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => m.navigate(`/factory/sales/pending-invoices/${order.id}/verify`)}
                  data-testid="button-proforma-vs-loaded"
                >
                  <GitCompare className="h-4 w-4" />
                  {t("factory-sales.proformaVsLoaded")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}

            {renderAdminActions()}

            <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
              {t("factory-sales.export")}
            </DropdownMenuLabel>
            <DropdownMenuItem onClick={m.handleExportExcel} data-testid="button-export-excel">
              <FileSpreadsheet className="h-4 w-4" />
              {t("factory-sales.exportExcel")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={m.handleExportExcelNoCharges} data-testid="button-export-excel-no-charges">
              <FileSpreadsheet className="h-4 w-4" />
              {t("factory-sales.exportExcelNoCharges")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={m.handleExportPdf} data-testid="button-export-pdf">
              <FileText className="h-4 w-4" />
              {t("factory-sales.exportPdf")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={m.handleExportPdfNoCharges} data-testid="button-export-pdf-no-charges">
              <FileText className="h-4 w-4" />
              {t("factory-sales.exportPdfNoCharges")}
            </DropdownMenuItem>
            {m.isAdmin && (
              <DropdownMenuItem onClick={m.handleExportLoadingStatus} data-testid="button-export-loading-status">
                <FileSpreadsheet className="h-4 w-4" />
                {t("factory-sales.exportExcelLoadingStatus")}
              </DropdownMenuItem>
            )}

            {renderEditControls()}
            {m.isAdmin && m.canChange && v.isFinalized && (
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => m.setRevertDialogOpen(true)}
                data-testid="button-unfinalize"
              >
                <RotateCcw className="h-4 w-4" />
                {t("factory-sales.revertInvoice")}
              </DropdownMenuItem>
            )}
            {m.canChange && order.status !== "FINALIZED" && order.status !== "CANCELLED" && (
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => m.setDeleteDialogOpen(true)}
                data-testid="button-delete-invoice"
              >
                <Trash2 className="h-4 w-4" />
                {t("factory-sales.deleteInvoice")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Controlled dialogs outside dropdown */}
      <FactoryInvoiceDetailDialog1 model={m.model} />

      <FactoryInvoiceDetailDialog2 model={m.model} />
    </div>
  );
}

function CustomerSection({ order }: { order: OrderDetail }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-wrap gap-6">
      <div>
        <p className="text-sm text-muted-foreground">{t("factory-sales.customer")}</p>
        <p className="font-semibold text-lg" data-testid="text-customer-name">
          {order.customerName || "-"}
        </p>
      </div>
      {renderContainerNumber(order)}
      {renderCarrier(order)}
      {renderDestination(order)}
    </div>
  );
}

function renderContainerNumber(order: OrderDetail) {
  return (
    order.containerNumber && (
      <div>
        <p className="text-sm text-muted-foreground">
          <FactorySalesMessage k="factory-sales.containerNo" />
        </p>
        <p className="font-semibold font-mono" data-testid="text-container-number">
          {order.containerNumber}
        </p>
      </div>
    )
  );
}

function renderCarrier(order: OrderDetail) {
  return (
    order.shippingCompany && (
      <div>
        <p className="text-sm text-muted-foreground">
          <FactorySalesMessage k="factory-sales.shipping" />
        </p>
        <p className="font-semibold" data-testid="text-shipping-company">
          {order.shippingCompany}
        </p>
      </div>
    )
  );
}

function renderDestination(order: OrderDetail) {
  return (
    order.destination && (
      <div>
        <p className="text-sm text-muted-foreground">
          <FactorySalesMessage k="factory-sales.destination2" />
        </p>
        <p className="font-semibold" data-testid="text-destination">
          {order.destination}
        </p>
      </div>
    )
  );
}
