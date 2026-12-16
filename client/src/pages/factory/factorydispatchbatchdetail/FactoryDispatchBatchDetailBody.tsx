// Extracted from ./FactoryDispatchBatchDetail.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { batchProgressColumns, closedBatchRideColumns } from "./dispatchBatchReadColumns";
import { Plus, Truck, Package, Scale, DollarSign, Eye, ScanLine, RotateCcw } from "lucide-react";
import { fmt } from "./utils";
import { RideStatusBadge } from "./components/RideStatusBadge";
import { BatchInfoCard } from "./components/BatchInfoCard";
import { EmptyState } from "@/components/ui/page-state";
import type {
  FactoryDispatchBatchDetailModel,
  FactoryDispatchBatchDetailView,
} from "./FactoryDispatchBatchDetailModel";

export function FactoryDispatchBatchDetailBody({
  bd,
  view,
  batchId,
}: {
  bd: FactoryDispatchBatchDetailModel;
  view: FactoryDispatchBatchDetailView;
  batchId: NonNullable<FactoryDispatchBatchDetailModel["batchId"]>;
}) {
  const { selectedCompany } = useCompany();
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, bd.me?.role, batchId, view.batch.status]);
  const progress = useToolbarColumnRules(
    view.progress,
    batchProgressColumns,
    scope,
    "dispatch-batch-progress",
    "Proforma progress column filters"
  );
  // Active scan/reopen candidates stay visible. Only a closed read-only batch may filter truck rides.
  const rides = useToolbarColumnRules(
    view.isReadOnly ? view.rides : [],
    closedBatchRideColumns,
    scope,
    "dispatch-batch-rides",
    "Truck ride column filters"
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
                  <Package className="w-4 h-4" /> Proforma Progress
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
                  emptyMessage="No rows match the column filters."
                  columns={[
                    {
                      id: "article",
                      header: "Article",
                      phone: "title",
                      className: "font-mono",
                      cell: (p) => p.articleCode,
                    },
                    { id: "target", header: "Target", numeric: true, cell: (p) => p.proformaQty },
                    {
                      id: "scanned",
                      header: "Scanned",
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
                      header: "Rem.",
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
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <Truck className="w-4 h-4" /> Truck Rides
                {view.canChangeBatch && (
                  <Button size="sm" variant="outline" className="ms-auto" onClick={() => bd.setAddRideOpen(true)}>
                    <Plus className="w-3.5 h-3.5 me-1" /> Add
                  </Button>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {view.isReadOnly && rides.controls}
              {view.rides.length === 0 ? (
                <EmptyState
                  icon={Truck}
                  title="No truck rides yet"
                  className="border-0"
                  action={
                    view.canChangeBatch ? (
                      <Button size="sm" variant="outline" onClick={() => bd.setAddRideOpen(true)}>
                        <Plus className="w-4 h-4 me-1" /> Add first ride
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <DataTable
                  wrapperClassName="rounded-none border-0"
                  rows={view.isReadOnly ? rides.filteredRows : view.rides}
                  emptyMessage="No truck rides match the column filters."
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
                      header: "Truck",
                      phone: "title",
                      cell: (ride) => ride.truckPlate || <span className="text-muted-foreground">—</span>,
                    },
                    {
                      id: "driver",
                      header: "Driver",
                      cell: (ride) => ride.driverName || <span className="text-muted-foreground">—</span>,
                    },
                    { id: "bales", header: "Bales", numeric: true, cell: (ride) => fmt(ride.baleCount, 0) },
                    { id: "weight", header: "Weight", numeric: true, cell: (ride) => fmt(ride.totalWeightKg) },
                    { id: "amount", header: "Amount", numeric: true, cell: (ride) => fmt(ride.totalAmount) },
                    { id: "status", header: "Status", cell: (ride) => <RideStatusBadge status={ride.status} /> },
                    {
                      id: "actions",
                      header: "",
                      label: "Actions",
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
                              <ScanLine className="w-3.5 h-3.5 me-1" /> Scan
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
                              <RotateCcw className="w-3.5 h-3.5 me-1" /> Reopen
                            </Button>
                          )}
                          {ride.status === "DISPATCHED" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => bd.navigate(`/factory/dispatch-batches/${batchId}/rides/${ride.id}/scan`)}
                              data-testid={`button-view-scan-${ride.id}`}
                            >
                              <Eye className="w-3.5 h-3.5 me-1" /> View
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
          <span className="text-xs">Rides</span>
        </div>
        <p className="text-2xl font-bold" data-testid="text-total-rides">
          {view.rides.length}
        </p>
        <p className="text-xs text-muted-foreground">
          {view.rides.filter((r) => r.status === "DISPATCHED").length} dispatched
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
            <span className="text-xs">Bales</span>
          </div>
          <p className="text-2xl font-bold" data-testid="text-total-bales">
            {fmt(view.totalBales, 0)}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Scale className="w-4 h-4" />
            <span className="text-xs">Weight (kg)</span>
          </div>
          <p className="text-2xl font-bold" data-testid="text-total-weight">
            {fmt(view.totalWeight)}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <DollarSign className="w-4 h-4" />
            <span className="text-xs">Total Value</span>
          </div>
          <p className="text-2xl font-bold" data-testid="text-total-value">
            {view.batch.currency} {fmt(view.totalValue)}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
