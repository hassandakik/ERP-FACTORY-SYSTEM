import { useMemo } from "react";
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useLocation } from "wouter";
import {
  RefreshCw,
  AlertTriangle,
  Plus,
  Container,
  CheckCircle2,
  FileDown,
  RotateCcw,
  Package,
  Boxes,
  Truck,
  Scale,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useFactoryStockAllocationV5Model } from "./useFactoryStockAllocationV5Model";
import { FactoryStockAllocationV5Dialog1 } from "./components/FactoryStockAllocationV5Dialog1";
import { FactoryStockAllocationV5Dialog2 } from "./components/FactoryStockAllocationV5Dialog2";
import { FactoryStockAllocationV5Dialog3 } from "./components/FactoryStockAllocationV5Dialog3";
import { FactoryStockAllocationV5Dialog4 } from "./components/FactoryStockAllocationV5Dialog4";
import { FactoryStockAllocationV5Dialog5 } from "./components/FactoryStockAllocationV5Dialog5";
import { FactoryStockAllocationV5Dialog6 } from "./components/FactoryStockAllocationV5Dialog6";
import { FactoryStockAllocationV5Dialog7 } from "./components/FactoryStockAllocationV5Dialog7";
import { FactoryStockAllocationV5Dialog8 } from "./components/FactoryStockAllocationV5Dialog8";
import { FactoryStockAllocationV5Table } from "./FactoryStockAllocationV5Table";
import { FactoryStockAllocationV5Toolbar } from "./FactoryStockAllocationV5Toolbar";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { v5AllocationColumns } from "./v5AllocationColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export default function FactoryStockAllocationV5() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const model = useFactoryStockAllocationV5Model();
  const mhd = useFactoryMhdView();
  const recordChanges = useExistingRecordChangeAccess();
  const [, setLocation] = useLocation();
  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const columns = useMemo(() => v5AllocationColumns(mhd.nameFor), [mhd]);
  // Rules run after the toolbar and feed both the desktop table and the phone list.
  const columnRules = useToolbarColumnRules(
    model.rows,
    columns,
    JSON.stringify(["factory-v5-allocation", companyId, mhd.mode, mhd.revision]),
    "factory-v5-allocation",
    t("factory-sales.stockAllocation2")
  );
  const shownModel = useMemo(() => ({ ...model, rows: columnRules.filteredRows }), [model, columnRules.filteredRows]);
  const mhdRows = useMemo(
    () => mhd.sortRows(columnRules.filteredRows, (row) => row.articleCode),
    [mhd, columnRules.filteredRows]
  );
  /* ── Render ───────────────────────────────────────────────────────────── */
  return (
    <div className="flex min-w-0 flex-col pb-6" data-testid="factory-stock-allocation-v5-page">
      <section className="px-3 pb-3 pt-5 sm:px-5">
        <AllocationHeader model={model} recordChanges={recordChanges} setLocation={setLocation} />
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-5">
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-violet-500/25 bg-violet-500/[0.08] p-3.5 shadow-sm">
            <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-500 sm:flex">
              <Package className="h-5 w-5" />
            </div>
            <TotalProductsSection model={model} />
          </div>
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-success-soft-border bg-emerald-500/[0.07] p-3.5 shadow-sm">
            <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success-soft-foreground sm:flex">
              <Boxes className="h-5 w-5" />
            </div>
            <StockAvailableSection model={model} />
          </div>
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-warning-soft-border bg-amber-500/[0.07] p-3.5 shadow-sm">
            <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning-soft-foreground sm:flex">
              <Container className="h-5 w-5" />
            </div>
            <ExpectedToLoadSection model={model} />
          </div>
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.07] p-3.5 shadow-sm">
            <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500 sm:flex">
              <Truck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.totalLoaded")}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-sky-500">
                {(model.totals?.totalLoaded ?? 0).toLocaleString()}
              </p>
            </div>
          </div>
          <div className="col-span-2 flex min-w-0 items-center gap-3 rounded-xl border border-destructive-soft-border bg-rose-500/[0.07] p-3.5 shadow-sm lg:col-span-1">
            <div className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-destructive-soft text-destructive-soft-foreground sm:flex">
              <Scale className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.netAvailableBalance")}</p>
              <p
                className={cn(
                  "mt-1 text-2xl font-bold tabular-nums",
                  (model.totals?.freeToPromise ?? 0) < 0
                    ? "text-destructive-soft-foreground"
                    : "text-success-soft-foreground"
                )}
              >
                {(model.totals?.freeToPromise ?? 0).toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Row 2: Toolbar (search + filters + icon buttons) ──────────────── */}
      <FactoryStockAllocationV5Toolbar model={model} />

      {/* Content */}
      {columnRules.controls && <div className="px-3 pb-2 sm:px-5">{columnRules.controls}</div>}
      {columnRules.noMatches ? (
        <p className="p-6 text-center text-sm text-muted-foreground" data-testid="factory-v5-allocation-no-matches">
          {t("factory-sales.noProductsMatchThe")}
        </p>
      ) : (
        <FactoryStockAllocationV5Table
          model={shownModel}
          mhd={mhd}
          recordChanges={recordChanges}
          setLocation={setLocation}
          mhdRows={mhdRows}
          totalProductCount={model.rows.length}
        />
      )}

      {/* Add Containers dialog */}
      <FactoryStockAllocationV5Dialog1 model={model} />

      {/* Edit Draft Quantities dialog */}
      <FactoryStockAllocationV5Dialog2 model={model} />

      {/* Close Proforma confirmation dialog */}
      <FactoryStockAllocationV5Dialog3 model={model} />

      {/* Link Existing Container dialog */}
      <FactoryStockAllocationV5Dialog4 model={model} />

      {/* Restore Cancelled Container dialog */}
      <FactoryStockAllocationV5Dialog5 model={model} />

      {/* Cancel Container — DRAFT */}
      <FactoryStockAllocationV5Dialog6 model={model} />

      {/* Cancel Container — LOADING */}
      <FactoryStockAllocationV5Dialog7 model={model} />

      {/* Export Excel dialog */}
      <FactoryStockAllocationV5Dialog8 model={model} />
    </div>
  );
}

function ExpectedToLoadSection({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.expectedToLoad")}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-warning-soft-foreground">
        {(model.totals?.expectedToLoad ?? 0).toLocaleString()}
      </p>
    </div>
  );
}

function StockAvailableSection({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.stockAvailable")}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-success-soft-foreground">
        {(model.totals?.stockAvailable ?? 0).toLocaleString()}
      </p>
    </div>
  );
}

function TotalProductsSection({ model }: { model: ReturnType<typeof useFactoryStockAllocationV5Model> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.totalProducts")}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{(model.query.data?.rows.length ?? 0).toLocaleString()}</p>
    </div>
  );
}

function AllocationHeader({
  model,
  recordChanges,
  setLocation,
}: {
  model: ReturnType<typeof useFactoryStockAllocationV5Model>;
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  setLocation: ReturnType<typeof useLocation>[1];
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <PageHeader
      title={t("factory-sales.stockAllocation")}
      icon={<Package className="h-5 w-5" />}
      subtitle={t("factory-sales.monitorProductStockExpected")}
      meta={
        model.totals && model.totals.shortageCount > 0 ? (
          <Badge variant="destructive" className="gap-1 text-xs">
            <AlertTriangle className="h-3 w-3" />
            {tNode("factory-sales.shortages2", { shortageCount: model.totals.shortageCount })}
          </Badge>
        ) : undefined
      }
    >
      <Button
        size="icon"
        variant="outline"
        className="h-9 w-9 rounded-lg"
        onClick={model.handleRefresh}
        disabled={model.query.isFetching}
        aria-label={t("factory-sales.refreshStockAllocation")}
        data-testid="button-v5-refresh"
      >
        {model.refreshFlash ? (
          <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
        ) : (
          <RefreshCw className={cn("h-4 w-4", model.query.isFetching && "animate-spin")} />
        )}
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-9 gap-1.5 rounded-lg"
        onClick={() => model.setExportDialogOpen(true)}
        disabled={model.rows.length === 0}
        data-testid="button-v5-export-excel"
      >
        <FileDown className="h-4 w-4" />
        {t("factory-sales.export")}
      </Button>
      {recordChanges.allowed && (
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 rounded-lg"
          onClick={() => model.setRestoreDialogOpen(true)}
          data-testid="button-v5-restore-cancelled"
        >
          <RotateCcw className="h-4 w-4" />
          {t("factory-sales.restoreCancelled")}
        </Button>
      )}
      {!recordChanges.isCreateOnly && <CreateProformaButton setLocation={setLocation} />}
    </PageHeader>
  );
}

function CreateProformaButton({ setLocation }: { setLocation: ReturnType<typeof useLocation>[1] }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      size="sm"
      className="h-9 gap-1.5 rounded-lg bg-violet-600 text-white shadow-md shadow-violet-500/20 hover:bg-violet-700"
      onClick={() => setLocation("/factory/stock-allocation-v5/proformas/new")}
      data-testid="button-v5-open-create-proforma"
    >
      <Plus className="h-4 w-4" />
      {t("factory-sales.createProforma")}
    </Button>
  );
}
