/**
 * Factory POS page shell.
 *
 * Keeps its route and default export. The cart, product search, edit-mode
 * hydration, print snapshot and mutations live in
 * ./factorypos/useFactoryPosModel; the toolbar, mobile cart, desktop cart,
 * product browser, mobile sheets, history table, print receipt and dialogs are
 * separate views under ./factorypos.
 */
import { Check, History, Layers3, Package, Pencil, Plus, ShoppingCart, Wallet } from "lucide-react";
import { useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { FactorySalesDispatchSwitcher } from "../shared/FactorySalesDispatchSwitcher";
import { useFactoryPosModel } from "./useFactoryPosModel";
import { FactoryPosToolbar } from "./FactoryPosToolbar";
import { FactoryPosMobileCart } from "./FactoryPosMobileCart";
import { FactoryPosCartTable } from "./FactoryPosCartTable";
import { FactoryPosProductBrowser } from "./FactoryPosProductBrowser";
import { FactoryPosMobileSheets } from "./FactoryPosMobileSheets";
import { FactoryPosDialogs, FactoryPosHistory } from "./FactoryPosHistoryAndDialogs";
import { formatNum } from "./utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

/**
 * Keyed on the sale being edited, so leaving edit mode ("New sale") or opening
 * another sale starts from a fresh cart instead of the previous sale's state.
 */
// Phones save from the sticky bar at the bottom (FactoryPosMobileSheets); a second Save here was a duplicate.
const COMPLETE_SALE_CLASSES =
  "gap-1 bg-orange-600 text-white hover:bg-orange-700 max-md:hidden dark:bg-orange-500 dark:hover:bg-orange-600 sm:gap-2";

export default function FactoryPOS() {
  const editKey = new URLSearchParams(useSearch()).get("edit") ?? "new";
  return <FactoryPOSScreen key={editKey} />;
}

function FactoryPOSScreen() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const model = useFactoryPosModel();

  return (
    <div className="space-y-4 pb-6" data-testid="factory-pos-page">
      <FactorySalesDispatchSwitcher />
      <section className="relative overflow-hidden rounded-2xl border border-warning-soft-border bg-card px-4 pt-4 shadow-sm sm:px-5 sm:pt-5">
        <div
          className="pointer-events-none absolute -end-12 -top-32 h-60 w-80 rounded-full bg-warning-soft blur-3xl"
          aria-hidden="true"
        />
        <div className="relative">
          <FactoryPosHeader model={model} />
        </div>
      </section>

      {model.editSaleData?.hasRefSacs && (
        <p role="alert" className="rounded-lg border p-3 text-sm">
          {t("factory-sales.thisSaleContainsRef")}
        </p>
      )}
      {/* Display-only KPIs reuse the existing cart totals, without recalculating them. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label={t("factory-sales.currentSaleOverview")}>
        <div
          className="flex items-center justify-between rounded-2xl border border-blue-500/25 bg-blue-600/15 p-4 shadow-sm"
          data-testid="pos-kpi-items"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.items")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{model.validRows.length}</p>
          </div>
          <span className="rounded-xl bg-blue-500/15 p-3 text-blue-600 dark:text-blue-400">
            <Package className="h-6 w-6" />
          </span>
        </div>
        <div
          className="flex items-center justify-between rounded-2xl border border-violet-500/25 bg-blue-600/15 p-4 shadow-sm"
          data-testid="pos-kpi-qty"
        >
          <div>
            <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.qty")}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{model.totalQty}</p>
          </div>
          <span className="rounded-xl bg-violet-500/15 p-3 text-violet-600 dark:text-violet-400">
            <Layers3 className="h-6 w-6" />
          </span>
        </div>
        <div
          className="col-span-2 flex items-center justify-between rounded-2xl border border-success-soft-border sm:col-span-1 bg-emerald-600/15 p-4 shadow-sm"
          data-testid="pos-kpi-total"
        >
          <TotalSection model={model} />
          <span className="rounded-xl bg-success-soft p-3 text-success-soft-foreground">
            <Wallet className="h-6 w-6" />
          </span>
        </div>
      </div>

      {/* ── Toolbar ── */}
      <FactoryPosToolbar model={model} />

      {/* ── MOBILE card list (hidden on md+) ── */}
      <FactoryPosMobileCart model={model} />

      {/* ── DESKTOP: table + right product panel (hidden on mobile) ── */}
      <div className="hidden flex-col gap-4 md:flex lg:flex-row lg:items-start">
        {/* Main Table */}
        <Card className="flex-1 overflow-hidden min-w-0 rounded-2xl border-border/70 shadow-sm">
          <FactoryPosCartTable model={model} />
        </Card>

        {/* Right: Product Browser */}
        <FactoryPosProductBrowser model={model} />
      </div>

      {/* ── History ── */}
      <FactoryPosHistory model={model} />

      {/* ── Mobile sheets, FAB and sticky save bar ── */}
      <FactoryPosMobileSheets model={model} />

      {/* ── Print + void dialogs ── */}
      <FactoryPosDialogs model={model} />
    </div>
  );
}

function TotalSection({ model }: { model: ReturnType<typeof useFactoryPosModel> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.total")}</p>
      <p className="mt-1 truncate text-2xl font-bold tabular-nums">
        {model.ccPrefix}
        {formatNum(model.total)}
      </p>
    </div>
  );
}

function FactoryPosHeader({ model }: { model: ReturnType<typeof useFactoryPosModel> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { editSaleId, saleMutation, editMutation } = model;
  const isSaving = saleMutation.isPending || editMutation.isPending;
  return (
    <PageHeader
      title={
        editSaleId
          ? t("factory-sales.editing", {
              saleNumber: String(model.editSaleData?.saleNumber || t("factory-sales.sale")),
            })
          : t("factory-sales.factoryPos")
      }
      subtitle={t("factory-sales.quickSalesForFactory")}
      icon={<ShoppingCart className="h-5 w-5 text-warning-soft-foreground" />}
    >
      <div className="flex w-full flex-wrap gap-2 sm:w-auto *:flex-1 sm:*:flex-none">
        {editSaleId ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => model.navigate("/factory/pos")}
            data-testid="button-new-sale"
          >
            <Plus className="me-1 h-4 w-4" />
            <span>{t("factory-sales.newSale")}</span>
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => model.setShowHistory((h) => !h)}
            data-testid="button-toggle-history"
          >
            <History className="me-1 h-4 w-4" />
            <span>{t("factory-sales.history")}</span>
          </Button>
        )}
        <Button
          size="sm"
          onClick={model.handleSubmit}
          disabled={
            model.validRows.length === 0 || isSaving || model.refSacScanning || !!model.editSaleData?.hasRefSacs
          }
          className={COMPLETE_SALE_CLASSES}
          data-testid="button-complete-sale"
        >
          {isSaving ? (
            "..."
          ) : editSaleId ? (
            <>
              <span>{t("factory-sales.update")}</span>
              <Pencil className="h-4 w-4" />
            </>
          ) : (
            <>
              <span>{t("factory-sales.save")}</span>
              <Check className="h-4 w-4" />
            </>
          )}
        </Button>
      </div>
    </PageHeader>
  );
}
