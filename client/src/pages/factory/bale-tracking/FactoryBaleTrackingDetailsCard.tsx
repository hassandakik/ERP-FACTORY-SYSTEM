// Extracted from ./FactoryBaleTracking.tsx
import { formatQuantity } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Package, Truck, FileText, CheckCircle, Clock, ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import type { useLocation } from "wouter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

export interface BaleSearchResult {
  bale: {
    referenceNumber: string;
    articleCode: string;
    productName: string;
    weightKg: string;
    status: string;
  } | null;
  status: "IN_STOCK" | "RESERVED_FOR_DISPATCH" | "SOLD";
  dispatch: {
    scanId: number;
    batchId: number;
    batchNumber: string;
    batchStatus: string;
    truckRideId: number;
    rideNumber: number;
    truckPlate: string | null;
    driverName: string | null;
    rideStatus: string;
    customerId: number;
    customerName: string;
    proformaName: string | null;
    articleCode: string | null;
    productName: string | null;
    weightKg: string;
    amount: string;
    currency: string;
    scannedAt: string;
    invoiceNumber: string | null;
    orderId: number | null;
  } | null;
}

export const STATUS_CONFIG = {
  IN_STOCK: {
    get label() {
      return factoryStockText("factory-stock.inStock");
    },
    color: "bg-muted text-muted-foreground",
    icon: Package,
  },
  RESERVED_FOR_DISPATCH: {
    get label() {
      return factoryStockText("factory-stock.reservedForDispatch");
    },
    color: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
    icon: Truck,
  },
  SOLD: {
    get label() {
      return factoryStockText("factory-stock.sold");
    },
    color: "bg-success-soft text-success-soft-foreground",
    icon: CheckCircle,
  },
};

function BaleInfoGrid({
  baleInfo,
  mhd,
}: {
  baleInfo: NonNullable<BaleSearchResult["bale"]>;
  mhd: ReturnType<typeof useFactoryMhdView>;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm min-[420px]:grid-cols-2">
      {baleInfo.articleCode && (
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{t("factory-stock.articleCode")}</p>
          <p className="break-all font-mono font-medium" data-testid="text-bale-article">
            {baleInfo.articleCode}
          </p>
        </div>
      )}
      {baleInfo.productName && (
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{t("factory-stock.product")}</p>
          <p className="wrap-break-word" data-testid="text-bale-product">
            {mhd.nameFor(baleInfo.articleCode, baleInfo.productName)}
          </p>
        </div>
      )}
      {baleInfo.weightKg && (
        <div>
          <p className="text-xs text-muted-foreground">{t("factory-stock.weight")}</p>
          <p className="font-mono" data-testid="text-bale-weight">
            {tNode("factory-stock.kg14", { weightKg: formatQuantity(baleInfo.weightKg) })}
          </p>
        </div>
      )}
    </div>
  );
}

export function FactoryBaleTrackingDetailsCard({
  statusCfg,
  submitted,
  baleInfo,
  mhd,
  result,
  navigate,
}: {
  statusCfg: { label: string; color: string; icon: LucideIcon };
  submitted: string;
  baleInfo: {
    referenceNumber: string;
    articleCode: string;
    productName: string;
    weightKg: string;
    status: string;
  } | null;
  mhd: ReturnType<typeof useFactoryMhdView>;
  result: BaleSearchResult;
  navigate: ReturnType<typeof useLocation>[1];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const dispatch = result.dispatch;
  return (
    <div className="space-y-4">
      {/* Status header card */}
      <Card>
        <CardContent className="pt-4">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge className={`${statusCfg.color} px-3 py-1 text-sm`} data-testid="badge-bale-status">
              {statusCfg.label}
            </Badge>
            <span className="min-w-0 break-all font-mono text-lg font-bold" data-testid="text-bale-reference">
              {submitted}
            </span>
          </div>

          {baleInfo && <BaleInfoGrid baleInfo={baleInfo} mhd={mhd} />}
        </CardContent>
      </Card>

      {/* Dispatch info */}
      {dispatch && (
        <Card>
          <DispatchInformationCardHeader />
          <CardContent className="pb-4">
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm min-[420px]:grid-cols-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("factory-stock.batch")}</p>
                <button
                  className="max-w-full break-all text-start font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  onClick={() => navigate(`/factory/dispatch-batches/${dispatch.batchId}`)}
                  data-testid="link-batch"
                >
                  {dispatch.batchNumber}
                </button>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("factory-stock.batchStatus")}</p>
                <Badge className={STATUS_CONFIG[result.status as keyof typeof STATUS_CONFIG]?.color || ""}>
                  {dispatch.batchStatus}
                </Badge>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("factory-stock.customer")}</p>
                <p className="wrap-break-word" data-testid="text-dispatch-customer">
                  {dispatch.customerName || "—"}
                </p>
              </div>
              {dispatch.proformaName && (
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{t("factory-stock.proforma")}</p>
                  <p className="wrap-break-word">{dispatch.proformaName}</p>
                </div>
              )}
              <div>
                <p className="text-xs text-muted-foreground">{t("factory-stock.truckRide")}</p>
                <p className="font-mono">#{dispatch.rideNumber}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("factory-stock.rideStatus")}</p>
                <Badge variant="outline" className="text-xs">
                  {dispatch.rideStatus}
                </Badge>
              </div>
              {dispatch.truckPlate && (
                <div>
                  <p className="text-xs text-muted-foreground">{t("factory-stock.truckPlate")}</p>
                  <p className="font-mono">{dispatch.truckPlate}</p>
                </div>
              )}
              {dispatch.driverName && (
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{t("factory-stock.driver")}</p>
                  <p className="wrap-break-word">{dispatch.driverName}</p>
                </div>
              )}
              {dispatch.amount && (
                <div>
                  <p className="text-xs text-muted-foreground">{t("factory-stock.amount")}</p>
                  <p className="font-mono font-medium">
                    {dispatch.currency} {formatQuantity(dispatch.amount)}
                  </p>
                </div>
              )}
            </div>

            {/* Invoice info if sold */}
            {dispatch.invoiceNumber && dispatch.orderId && (
              <div className="mt-4 flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{t("factory-stock.invoice")}</p>
                  <p className="break-all font-mono font-semibold" data-testid="text-invoice-number">
                    {dispatch.invoiceNumber}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => navigate(`/factory/sales/invoices/${dispatch.orderId}`)}
                  data-testid="button-view-invoice"
                >
                  <FileText className="w-3.5 h-3.5 me-1.5" />
                  {t("factory-stock.viewInvoice")}
                </Button>
              </div>
            )}

            <div className="mt-3 flex justify-stretch sm:justify-end">
              <Button
                size="sm"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => navigate(`/factory/dispatch-batches/${dispatch.batchId}`)}
                data-testid="button-view-batch"
              >
                <ArrowRight className="w-3.5 h-3.5 me-1.5 rtl:-scale-x-100" />
                {t("factory-stock.viewDispatchBatch")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* In stock — no dispatch info */}
      {!result.dispatch && result.status === "IN_STOCK" && (
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-start gap-2 text-sm text-muted-foreground sm:items-center">
              <Clock className="mt-0.5 w-4 h-4 shrink-0 sm:mt-0" />
              {t("factory-stock.thisBaleIsCurrently")}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DispatchInformationCardHeader() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <CardHeader className="pb-2 pt-4">
      <CardTitle className="text-sm font-semibold flex items-center gap-2">
        <Truck className="w-4 h-4 text-muted-foreground" />
        {t("factory-stock.dispatchInformation")}
      </CardTitle>
    </CardHeader>
  );
}
