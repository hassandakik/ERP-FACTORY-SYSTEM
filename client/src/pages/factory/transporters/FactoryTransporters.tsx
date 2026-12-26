import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { useTransporterDirectory } from "./useTransporterDirectory";
import { AddTransporterDialog } from "./AddTransporterDialog";
import { useState, useEffect } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Plus, TruckIcon } from "lucide-react";
import { API } from "./FactoryTransportersPaymentDialog";
import { TransporterStatement } from "./FactoryTransportersTransporterStatement";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { FactoryTransportersFilterTable } from "./FactoryTransportersFilterTable";
import {
  transporterFields,
  transporterKinds,
  transporterLabels,
  type TransporterDirectoryRow,
} from "./factoryTransporterFilterModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

// ─────────────────────────────────────────────────────────────
// MAIN PAGE — list
// ─────────────────────────────────────────────────────────────
export default function FactoryTransporters() {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const { AdminDialog } = useAdminOverride();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const canAddTransporter = useExistingRecordChangeAccess().canCreate("POST", API);
  useEffect(() => {
    setSelectedId(null);
    setAddOpen(false);
  }, [selectedCompany?.id]);
  const { isLoading, transportersError, refetchTransporters, scopeError, transporters, headers } =
    useTransporterDirectory();
  if (selectedId !== null && transporters.some((row) => row.id === selectedId)) {
    return (
      <div className="min-w-0 p-2 sm:p-6">
        <TransporterStatement transporterId={selectedId} onBack={() => setSelectedId(null)} />
      </div>
    );
  }

  const renderFactoryTransportersFilterTable = () =>
    isLoading ? (
      <div className="p-6 space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    ) : scopeError || (transportersError && transporters.length === 0) ? (
      <ErrorState
        onAction={() => void refetchTransporters()}
        actionLabel={mt("factory-loading.tryAgain")}
        className="rounded-none border-0"
      />
    ) : transporters.length === 0 ? (
      <EmptyState
        icon={TruckIcon}
        title={mt("factory-loading.noTransportersYet")}
        description={mt("factory-loading.addYourFirstTransporter")}
        className="rounded-none border-0"
      />
    ) : (
      <FactoryTransportersFilterTable
        rows={headers.filteredRows}
        renderFilter={headers.render}
        onSelect={setSelectedId}
      />
    );
  return (
    <div className="min-w-0 space-y-4 p-2 sm:p-6">
      {/* Header */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <TransportersSection />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <RowsExportMenu
            title={mt("factory-loading.transporters")}
            rows={headers.filteredRows}
            columns={transporterFields.map((field) => ({
              header: transporterLabels[field],
              value: (row: TransporterDirectoryRow) => row[field],
              type: transporterKinds[field] === "number" ? ("number" as const) : ("text" as const),
            }))}
            disabled={isLoading || transportersError || scopeError || headers.filteredRows.length === 0}
            resource="factory.accounting"
            data-testid="button-export-transporters"
          />
          {canAddTransporter && (
            <Button
              onClick={() => setAddOpen(true)}
              size="sm"
              className="min-h-11"
              data-testid="button-add-transporter"
            >
              <Plus className="h-4 w-4 me-1" /> {mt("factory-loading.addTransporter")}
            </Button>
          )}
        </div>
      </div>

      {!isLoading && transporters.length > 0 && <TransporterDirectorySummary transporters={transporters} />}

      {headers.active && !scopeError && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">
            {mtNode("factory-loading.showingOfTransporters", {
              count: headers.filteredRows.length,
              count2: transporters.length,
            })}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={headers.clear}>
            {mt("factory-loading.clearColumnFilters")}
          </Button>
        </div>
      )}
      {/* Transporters list */}
      <Card>
        <CardContent className="p-0">{renderFactoryTransportersFilterTable()}</CardContent>
      </Card>

      <AddTransporterDialog open={addOpen} onClose={() => setAddOpen(false)} />
      {AdminDialog}
    </div>
  );
}

function TransporterDirectorySummary({ transporters }: { transporters: TransporterDirectoryRow[] }) {
  const { t: mt } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">
            {mt("factory-loading.totalTransporters")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="break-words text-xl font-semibold tabular-nums sm:text-2xl">{transporters.length}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">{mt("factory-loading.totalPaid")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className={`break-words text-xl font-semibold tabular-nums sm:text-2xl ${transporters.reduce((s, t) => s + t.totalPaid, 0) > 0 ? "text-success-soft-foreground" : ""}`}
          >
            {formatUsdOrZero(transporters.reduce((s, t) => s + t.totalPaid, 0))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">
            {mt("factory-loading.totalOutstanding")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className={`break-words text-xl font-semibold tabular-nums sm:text-2xl ${transporters.reduce((s, t) => s + t.outstanding, 0) > 0 ? "text-destructive-soft-foreground" : ""}`}
          >
            {formatUsdOrZero(transporters.reduce((s, t) => s + t.outstanding, 0))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function TransportersSection() {
  const { t: mt } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <TruckIcon className="h-6 w-6 text-warning-soft-foreground" />
      <div>
        <PageHeader
          title={mt("factory-loading.transporters")}
          subtitle={mt("factory-loading.trackChargesAndPayments")}
        />
      </div>
    </div>
  );
}
