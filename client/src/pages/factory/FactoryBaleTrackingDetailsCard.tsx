// Extracted from ./FactoryBaleTracking.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Package, Truck, FileText, CheckCircle, Clock, ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import type { useLocation } from "wouter";
import { formatNumber } from "@/lib/format/numbers";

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
  IN_STOCK: { label: "In Stock", color: "bg-muted text-muted-foreground", icon: Package },
  RESERVED_FOR_DISPATCH: {
    label: "Reserved for Dispatch",
    color: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
    icon: Truck,
  },
  SOLD: {
    label: "Sold",
    color: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
    icon: CheckCircle,
  },
};

function fmtNum(n: number | string) {
  const v = typeof n === "string" ? parseFloat(n) : n;
  if (isNaN(v)) return "0";
  return formatNumber(v, { maximumFractionDigits: 3 });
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

          {baleInfo && (
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm min-[420px]:grid-cols-2">
              {baleInfo.articleCode && (
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Article Code</p>
                  <p className="break-all font-mono font-medium" data-testid="text-bale-article">
                    {baleInfo.articleCode}
                  </p>
                </div>
              )}
              {baleInfo.productName && (
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Product</p>
                  <p className="wrap-break-word" data-testid="text-bale-product">
                    {mhd.nameFor(baleInfo.articleCode, baleInfo.productName)}
                  </p>
                </div>
              )}
              {baleInfo.weightKg && (
                <div>
                  <p className="text-xs text-muted-foreground">Weight</p>
                  <p className="font-mono" data-testid="text-bale-weight">
                    {fmtNum(baleInfo.weightKg)} kg
                  </p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dispatch info */}
      {result.dispatch && (
        <Card>
          <CardHeader className="pb-2 pt-4">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Truck className="w-4 h-4 text-muted-foreground" />
              Dispatch Information
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm min-[420px]:grid-cols-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Batch</p>
                <button
                  className="max-w-full break-all text-start font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  onClick={() => navigate(`/factory/dispatch-batches/${result.dispatch!.batchId}`)}
                  data-testid="link-batch"
                >
                  {result.dispatch.batchNumber}
                </button>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Batch Status</p>
                <Badge className={STATUS_CONFIG[result.status as keyof typeof STATUS_CONFIG]?.color || ""}>
                  {result.dispatch.batchStatus}
                </Badge>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Customer</p>
                <p className="wrap-break-word" data-testid="text-dispatch-customer">
                  {result.dispatch.customerName || "—"}
                </p>
              </div>
              {result.dispatch.proformaName && (
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Proforma</p>
                  <p className="wrap-break-word">{result.dispatch.proformaName}</p>
                </div>
              )}
              <div>
                <p className="text-xs text-muted-foreground">Truck Ride</p>
                <p className="font-mono">#{result.dispatch.rideNumber}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Ride Status</p>
                <Badge variant="outline" className="text-xs">
                  {result.dispatch.rideStatus}
                </Badge>
              </div>
              {result.dispatch.truckPlate && (
                <div>
                  <p className="text-xs text-muted-foreground">Truck Plate</p>
                  <p className="font-mono">{result.dispatch.truckPlate}</p>
                </div>
              )}
              {result.dispatch.driverName && (
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Driver</p>
                  <p className="wrap-break-word">{result.dispatch.driverName}</p>
                </div>
              )}
              {result.dispatch.amount && (
                <div>
                  <p className="text-xs text-muted-foreground">Amount</p>
                  <p className="font-mono font-medium">
                    {result.dispatch.currency} {fmtNum(result.dispatch.amount)}
                  </p>
                </div>
              )}
            </div>

            {/* Invoice info if sold */}
            {result.dispatch.invoiceNumber && result.dispatch.orderId && (
              <div className="mt-4 flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Invoice</p>
                  <p className="break-all font-mono font-semibold" data-testid="text-invoice-number">
                    {result.dispatch.invoiceNumber}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => navigate(`/factory/sales/invoices/${result.dispatch!.orderId}`)}
                  data-testid="button-view-invoice"
                >
                  <FileText className="w-3.5 h-3.5 me-1.5" />
                  View Invoice
                </Button>
              </div>
            )}

            <div className="mt-3 flex justify-stretch sm:justify-end">
              <Button
                size="sm"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => navigate(`/factory/dispatch-batches/${result.dispatch!.batchId}`)}
                data-testid="button-view-batch"
              >
                <ArrowRight className="w-3.5 h-3.5 me-1.5 rtl:-scale-x-100" />
                View Dispatch Batch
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
              This bale is currently in stock and has not been assigned to any dispatch batch.
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
