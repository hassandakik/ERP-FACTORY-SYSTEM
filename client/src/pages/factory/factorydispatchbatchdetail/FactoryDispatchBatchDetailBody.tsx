import { formatCount, formatNumber } from "@/lib/format";
// Extracted from ./FactoryDispatchBatchDetail.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { batchProgressColumns, closedBatchRideColumns } from "./dispatchBatchReadColumns";
import { Plus, Truck, Package, Scale, DollarSign, Eye, ScanLine, RotateCcw } from "lucide-react";
import { RideStatusBadge } from "./components/RideStatusBadge";
import { BatchInfoCard } from "./components/BatchInfoCard";
import { EmptyState } from "@/components/ui/page-state";
import type {
  FactoryDispatchBatchDetailModel,
  FactoryDispatchBatchDetailView,
} from "./FactoryDispatchBatchDetailModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

export function FactoryDispatchBatchDetailBody({
  bd,
  view,
  batchId,
}: {
  bd: FactoryDispatchBatchDetailModel;
  view: FactoryDispatchBatchDetailView;
  batchId: NonNullable<FactoryDispatchBatchDetailModel["batchId"]>;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, bd.me?.role, batchId, view.batch.status]);
  const progress = useToolbarColumnRules(
    view.progress,
    batchProgressColumns,
    scope,
    "dispatch-batch-progress",
    t("factory-loading.proformaProgressColumnFilters")
  );
  // Active scan/reopen candidates stay visible. Only a closed read-only batch may filter truck rides.
  const rides = useToolbarColumnRules(
    view.isReadOnly ? view.rides : [],
    closedBatchRideColumns,
    scope,
    "dispatch-batch-rides",
    t("factory-loading.truckRideColumnFilters")
  );
  return (
    <div className="flex-1 overflow-auto p-4 space-y-4">
      {renderDispatchTotals(view)}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-1 space-y-3">
          <BatchInfoCard
            batch={view.batch}
            customerName={view.customerName}
            proforma={view.proforma}
            finalInvoice={view.finalInvoice}
          />

          {view.progress.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <Package className="w-4 h-4" /> {t("factory-loading.proformaProgress")}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {progress.controls}
                <DataTable
                  className="text-xs"
                  wrapperClassName="rounded-none border-0"
                  rows={progress.filteredRows}
                  rowKey={(p) => p.articleCode}
                  rowProps={(p) => ({ "data-testid": `row-progress-${p.articleCode}` })}
                  emptyMessage={t("factory-loading.noRowsMatchThe2")}
                  columns={[
                    {
                      id: "article",
                      header: t("factory-loading.article"),
                      phone: "title",
                      className: "font-mono",
                      cell: (p) => p.articleCode,
                    },
                    { id: "target", header: t("factory-loading.target"), numeric: true, cell: (p) => p.proformaQty },
                    {
                      id: "scanned",
                      header: t("factory-loading.scanned"),
                      numeric: true,
                      cell: (p) => (
                        <span
                          className={p.scannedQty > p.proformaQty ? "text-warning-soft-foreground font-medium" : ""}
                        >
                          {p.scannedQty}
                        </span>
                      ),
                    },
                    {
                      id: "remaining",
                      header: t("factory-loading.rem"),
                      numeric: true,
                      cell: (p) => (
                        <span
                          className={
                            p.remaining < 0
                              ? "text-warning-soft-foreground"
                              : p.remaining === 0
                                ? "text-success-soft-foreground"
                                : ""
                          }
                        >
                          {p.remaining}
                        </span>
                      ),
                    },
                  ]}
                />
              </CardContent>
            </Card>
          )}
        </div>

        <div className="md:col-span-2">
          <Card>
            <TruckRidesCardHeader view={view} bd={bd} />
            <CardContent className="p-0">
              {view.isReadOnly && rides.controls}
              {view.rides.length === 0 ? (
                <NoTruckRidesYetSection view={view} bd={bd} />
              ) : (
                <DataTable
                  wrapperClassName="rounded-none border-0"
                  rows={view.isReadOnly ? rides.filteredRows : view.rides}
                  emptyMessage={t("factory-loading.noTruckRidesMatch")}
                  rowKey={(ride) => ride.id}
                  rowProps={(ride) => ({ "data-testid": `row-ride-${ride.id}` })}
                  columns={[
                    {
                      id: "number",
                      header: "#",
                      width: "3rem",
                      className: "font-mono text-muted-foreground",
                      cell: (ride) => ride.rideNumber,
                    },
                    {
                      id: "truck",
                      header: t("factory-loading.truck"),
                      phone: "title",
                      cell: (ride) => ride.truckPlate || <span className="text-muted-foreground">—</span>,
                    },
                    {
                      id: "driver",
                      header: t("factory-loading.driver"),
                      cell: (ride) => ride.driverName || <span className="text-muted-foreground">—</span>,
                    },
                    {
                      id: "bales",
                      header: t("factory-loading.bales3"),
                      numeric: true,
                      cell: (ride) => formatCount(ride.baleCount),
                    },
                    {
                      id: "weight",
                      header: t("factory-loading.weight"),
                      numeric: true,
                      cell: (ride) => formatNumber(ride.totalWeightKg),
                    },
                    {
                      id: "amount",
                      header: t("factory-loading.amount"),
                      numeric: true,
                      cell: (ride) => formatNumber(ride.totalAmount),
                    },
                    {
                      id: "status",
                      header: t("factory-loading.status"),
                      cell: (ride) => <RideStatusBadge status={ride.status} />,
                    },
                    {
                      id: "actions",
                      header: "",
                      label: t("factory-loading.actions"),
                      phone: "actions",
                      cell: (ride) => (
                        <div className="flex gap-1.5 justify-end">
                          {(ride.status === "LOADING" || ride.status === "DRAFT") && view.canChangeBatch && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => bd.navigate(`/factory/dispatch-batches/${batchId}/rides/${ride.id}/scan`)}
                              data-testid={`button-open-scanner-${ride.id}`}
                            >
                              <ScanLine className="w-3.5 h-3.5 me-1" /> {t("factory-loading.scan")}
                            </Button>
                          )}
                          {ride.status === "DISPATCHED" && view.canChangeBatch && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                bd.setReopenRideId(ride.id);
                                bd.setReopenReason("");
                              }}
                              data-testid={`button-reopen-ride-${ride.id}`}
                            >
                              <RotateCcw className="w-3.5 h-3.5 me-1" /> {t("factory-loading.reopen")}
                            </Button>
                          )}
                          {ride.status === "DISPATCHED" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => bd.navigate(`/factory/dispatch-batches/${batchId}/rides/${ride.id}/scan`)}
                              data-testid={`button-view-scan-${ride.id}`}
                            >
                              <Eye className="w-3.5 h-3.5 me-1" /> {t("factory-loading.view")}
                            </Button>
                          )}
                        </div>
                      ),
                    },
                  ]}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function renderTotalRides(view: FactoryDispatchBatchDetailView) {
  return (
    <Card>
      <CardContent className="pt-4">
        <div className="flex items-center gap-2 text-muted-foreground mb-1">
          <Truck className="w-4 h-4" />
          <span className="text-xs">
            <FactoryLoadingMessage k="factory-loading.rides" />
          </span>
        </div>
        <p className="text-2xl font-bold" data-testid="text-total-rides">
          {view.rides.length}
        </p>
        <p className="text-xs text-muted-foreground">
          {view.rides.filter((r) => r.status === "DISPATCHED").length}{" "}
          <FactoryLoadingMessage k="factory-loading.dispatched" />
        </p>
      </CardContent>
    </Card>
  );
}

function renderDispatchTotals(view: FactoryDispatchBatchDetailView) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {renderTotalRides(view)}
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Package className="w-4 h-4" />
            <span className="text-xs">
              <FactoryLoadingMessage k="factory-loading.bales3" />
            </span>
          </div>
          <p className="text-2xl font-bold" data-testid="text-total-bales">
            {formatCount(view.totalBales)}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Scale className="w-4 h-4" />
            <span className="text-xs">
              <FactoryLoadingMessage k="factory-loading.weightKg" />
            </span>
          </div>
          <p className="text-2xl font-bold" data-testid="text-total-weight">
            {formatNumber(view.totalWeight)}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <DollarSign className="w-4 h-4" />
            <span className="text-xs">
              <FactoryLoadingMessage k="factory-loading.totalValue" />
            </span>
          </div>
          <p className="text-2xl font-bold" data-testid="text-total-value">
            {view.batch.currency} {formatNumber(view.totalValue)}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function NoTruckRidesYetSection({
  view,
  bd,
}: {
  view: FactoryDispatchBatchDetailView;
  bd: FactoryDispatchBatchDetailModel;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <EmptyState
      icon={Truck}
      title={t("factory-loading.noTruckRidesYet")}
      className="border-0"
      action={
        view.canChangeBatch ? (
          <Button size="sm" variant="outline" onClick={() => bd.setAddRideOpen(true)}>
            <Plus className="w-4 h-4 me-1" /> {t("factory-loading.addFirstRide")}
          </Button>
        ) : undefined
      }
    />
  );
}

function TruckRidesCardHeader({
  view,
  bd,
}: {
  view: FactoryDispatchBatchDetailView;
  bd: FactoryDispatchBatchDetailModel;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <CardHeader className="pb-2">
      <CardTitle className="text-sm flex items-center gap-1.5">
        <Truck className="w-4 h-4" /> {t("factory-loading.truckRides")}
        {view.canChangeBatch && (
          <Button size="sm" variant="outline" className="ms-auto" onClick={() => bd.setAddRideOpen(true)}>
            <Plus className="w-3.5 h-3.5 me-1" /> {t("factory-loading.add")}
          </Button>
        )}
      </CardTitle>
    </CardHeader>
  );
}
