import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, Loader2, Save, FilePenLine, Package, Boxes, Scale } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { V5ProformaMobileLines } from "./V5ProformaMobileLines";
import { type Props } from "./useEditProformaV5DrawerState";
import { SearchField } from "@/components/ui/search-field";
import { useEditProformaV5DrawerModel } from "./EditProformaV5DrawerModel";
import { EditProformaV5LinesTable } from "./EditProformaV5LinesTable";
import { EditProformaV5StockToolbar } from "./EditProformaV5StockToolbar";
import { CATALOG_TRIGGER, V5_EDIT_ACTIVE_SWITCH } from "../shared/proformaA11y";
import { formatNumber } from "@/lib/format/numbers";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export default function EditProformaV5Drawer(props: Props) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const m = useEditProformaV5DrawerModel(props);

  return (
    <div className="flex min-w-0 flex-col bg-background pb-5" data-testid="page-edit-proforma-v5">
      <section className="px-3 pb-3 pt-5 sm:px-5">
        <PageHeader
          title={t("factory-sales.editProforma")}
          subtitle={t("factory-sales.stockAllocation")}
          icon={<FilePenLine className="h-5 w-5" />}
        />
        {!m.isLoading && !m.proformaQuery.isError && (
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-5">
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-violet-500/25 bg-violet-500/[0.07] p-3.5 shadow-sm">
              <Package className="hidden h-9 w-9 shrink-0 rounded-lg bg-violet-500/15 p-2 text-violet-500 sm:block" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("factory-sales.totalProducts")}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-violet-500">
                  {m.visibleRows.length.toLocaleString()}
                </p>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-success-soft-border bg-emerald-500/[0.07] p-3.5 shadow-sm">
              <Boxes className="hidden h-9 w-9 shrink-0 rounded-lg bg-success-soft p-2 text-success-soft-foreground sm:block" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("factory-sales.qtyContainer")}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-success-soft-foreground">
                  {m.totalQty.toLocaleString()}
                </p>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-warning-soft-border bg-amber-500/[0.07] p-3.5 shadow-sm">
              <Scale className="hidden h-9 w-9 shrink-0 rounded-lg bg-warning-soft p-2 text-warning-soft-foreground sm:block" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("factory-sales.totalKg2")}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-warning-soft-foreground">
                  {m.totalKg.toLocaleString()}
                </p>
              </div>
            </div>
            <TotalValueSection m={m} />
            <div className="col-span-2 lg:col-span-1 flex min-w-0 items-center gap-3 rounded-xl border border-destructive-soft-border bg-rose-500/[0.07] p-3.5 shadow-sm">
              <AlertTriangle className="hidden h-9 w-9 shrink-0 rounded-lg bg-destructive-soft p-2 text-destructive-soft-foreground sm:block" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("factory-sales.shortages")}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-destructive-soft-foreground">
                  {m.warningCount.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {m.isLoading ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : m.proformaQuery.isError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 text-center" role="alert">
          <AlertTriangle className="h-6 w-6 text-destructive" />
          <ErrorText className="text-sm text-destructive">
            {tNode("factory-sales.couldNotLoadThis", { message: m.proformaQuery.error.message })}
          </ErrorText>
          <Button variant="outline" onClick={voidAsync(() => m.proformaQuery.refetch())}>
            {t("factory-sales.retry")}
          </Button>
        </div>
      ) : (
        <>
          {/* Top fields */}
          <div className="mx-3 flex flex-wrap items-end gap-4 rounded-t-xl border bg-card/70 p-3.5 shadow-sm sm:mx-5 sm:p-4">
            <div className="flex flex-col gap-1.5 min-w-[200px] flex-1">
              <Label htmlFor="edit-v5-proforma-name" className="text-xs font-medium">
                {t("factory-sales.proformaName")} <span className="text-destructive">*</span>
              </Label>
              <Input
                id="edit-v5-proforma-name"
                data-testid="input-edit-v5-proforma-name"
                value={m.proformaName}
                onChange={(e) => m.setProformaName(e.target.value)}
                placeholder={t("factory-sales.proformaName2")}
              />
            </div>

            <div className="flex flex-col gap-1.5 min-w-[190px] flex-1">
              <Label htmlFor="edit-v5-proforma-destination" className="text-xs font-medium">
                {t("factory-sales.destination2")} <span className="text-destructive">*</span>
              </Label>
              <Input
                id="edit-v5-proforma-destination"
                data-testid="input-edit-v5-proforma-destination"
                value={m.destination}
                onChange={(e) => {
                  m.setDestination(e.target.value);
                  m.setAppliedPrice(null);
                }}
                placeholder={t("factory-sales.eGLShi")}
                list="edit-proforma-destination-suggestions"
              />
              <datalist id="edit-proforma-destination-suggestions">
                <option value="L'SHI" />
                <option value="MALI" />
                <option value="KINSHASA" />
              </datalist>
              {!m.proformaQuery.data?.destination && (
                <p className="text-xs text-muted-foreground">{t("factory-sales.oldProformaAssignIts")}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs font-medium">{t("factory-sales.status")}</Label>
              <div className="flex items-center gap-2 h-9">
                <Switch checked={m.isActive} onCheckedChange={m.setIsActive} {...V5_EDIT_ACTIVE_SWITCH} />
                <span className="text-sm text-muted-foreground">
                  {m.isActive ? t("factory-sales.active") : t("factory-sales.inactive")}
                </span>
              </div>
            </div>
            <div className="w-full sm:w-72">
              <Label className="mb-1 block text-xs font-medium">{t("factory-sales.search")}</Label>
              <SearchField
                value={m.articleSearch}
                onValueChange={m.setArticleSearch}
                placeholder={t("factory-sales.searchProductNameOr")}
                className="h-10 rounded-lg text-sm"
                data-testid="input-v5-edit-search"
                clearTestId="button-v5-edit-clear-search"
              />
            </div>
            <div className="w-full sm:w-56">
              <Label className="mb-1 block text-xs font-medium">{t("factory-sales.catalog")}</Label>
              <Select value={m.catalogFilter} onValueChange={m.setCatalogFilter}>
                <SelectTrigger {...CATALOG_TRIGGER} data-testid="select-v5-edit-catalog">
                  <SelectValue placeholder={t("factory-sales.allCatalogs")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t("factory-sales.allCatalogs")}</SelectItem>
                  {m.catalogCategories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                  {m.articleRows.some((row) => !row.categoryName?.trim()) && (
                    <SelectItem value="__uncategorized__">{t("factory-sales.uncategorized")}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
          <EditProformaV5StockToolbar m={m} />

          {/* Table */}
          <V5ProformaMobileLines
            variant="edit"
            rows={m.visibleRows}
            quantities={m.quantities}
            prices={m.prices}
            kgPrices={m.kgPrices}
            pricingModes={m.pricingModes}
            onQuantityChange={(code, value) => m.setQuantities((previous) => ({ ...previous, [code]: value }))}
            onPriceChange={(code, value) => m.setPrices((previous) => ({ ...previous, [code]: value }))}
            onKgPriceChange={(code, value) => m.setKgPrices((previous) => ({ ...previous, [code]: value }))}
            onModeChange={(code, value) => m.setPricingModes((previous) => ({ ...previous, [code]: value }))}
            weightPerBale={(code) => Number(m.map.get(code)?.weightPerBaleKg || 0)}
            shortageCount={(row, qty) => (qty > 0 && row.freeToPromise < 0 ? Math.abs(row.freeToPromise) : 0)}
            existingCodes={new Set(m.proformaQuery.data?.lines.map((line) => line.articleCode) ?? [])}
            onClear={(code) => m.setQuantities((previous) => ({ ...previous, [code]: "0" }))}
          />
          <EditProformaV5LinesTable m={m} />

          {/* Footer */}
          <EditProformaV5Footer m={m} />
        </>
      )}
    </div>
  );
}

function TotalValueSection({ m }: { m: ReturnType<typeof useEditProformaV5DrawerModel> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.07] p-3.5 shadow-sm">
      <Save className="hidden h-9 w-9 shrink-0 rounded-lg bg-sky-500/15 p-2 text-sky-500 sm:block" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{t("factory-sales.totalValue")}</p>
        <p className="mt-1 text-2xl font-bold tabular-nums text-sky-500">{m.totalValue.toLocaleString()}</p>
      </div>
    </div>
  );
}

function EditProformaV5Footer({ m }: { m: ReturnType<typeof useEditProformaV5DrawerModel> }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card/90 px-4 py-3 shadow-sm sm:mx-5">
      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
        <span>
          {tNode("factory-sales.linesVisible", {
            count: Number(m.filledLines),
            filledLines: <span className="font-semibold text-foreground">{m.filledLines}</span>,
          })}
        </span>
        <span>
          {tNode("factory-sales.visibleBales", {
            totalQty: <span className="font-semibold text-foreground">{m.totalQty}</span>,
          })}
        </span>
        {m.totalKg > 0 && (
          <span>
            {tNode("factory-sales.kg2", {
              totalKg: (
                <span className="font-semibold text-foreground">
                  {formatNumber(m.totalKg, { maximumFractionDigits: 1 })}
                </span>
              ),
            })}
          </span>
        )}
        {m.warningCount > 0 && (
          <span className="flex items-center gap-1 text-destructive">
            <AlertTriangle className="h-3 w-3" />
            {tNode("factory-sales.productsWithShortage", {
              count: Number(m.warningCount),
              warningCount: m.warningCount,
            })}
          </span>
        )}
        <span className="text-[11px] text-muted-foreground/60">{t("factory-sales.ctrlSToSave")}</span>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" onClick={m.onClose} data-testid="button-edit-v5-cancel">
          {t("factory-sales.cancel")}
        </Button>
        <Button
          onClick={() => m.saveMutation.mutate()}
          disabled={m.saveMutation.isPending || !m.proformaName.trim()}
          data-testid="button-edit-v5-save"
          className="bg-violet-600 text-white hover:bg-violet-700"
        >
          {m.saveMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin me-2" />
          ) : (
            <Save className="h-4 w-4 me-2" />
          )}
          {t("factory-sales.save")}
        </Button>
      </div>
    </div>
  );
}
