import { HiddenFileInput } from "@/components/ui/hidden-file-input";
import {
  BarChart2,
  CheckCircle,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  MapPin,
  Plus,
  Save,
  X,
} from "lucide-react";
import { PeriodFilter } from "@/components/ui/period-filter";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/PageHeader";
import { WorkspaceActions } from "@/components/ui/workspace-layout";
import type { ProfitSourceType, SellPriceSource } from "./useSupplierProfitCheckModel";
import {
  LandingCharges,
  OtwContainerPicker,
  ProfitSummary,
  type ProfitModel,
} from "./SupplierProfitCheckSetupOtwContainerPicker";
import { voidAsync } from "@/lib/voidAsync";
import { SavedProformaBanner } from "./SavedProformaBanner";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog, SupplierprofitcheckMessage } from "@/i18n/catalog/supplierprofitcheck";
/** Forgets the imported item list. */
function ClearImportedItemsButton({ model }: { model: ProfitModel }) {
  const { t, tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => model.setImportedRows([])}
      className="shrink-0 text-muted-foreground"
      data-testid="button-clear-import"
      title={t("supplierprofitcheck.clearImportedItems")}
    >
      <X className="w-4 h-4 me-1.5" /> {tNode("supplierprofitcheck.clearImport", { count: model.importedRows.length })}
    </Button>
  );
}

export function SupplierProfitCheckSetup({ model, embedded = false }: { model: ProfitModel; embedded?: boolean }) {
  const { t, tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  const saveStatus = renderAutosaveStatus(model);
  const renderButton = () =>
    model.loaded &&
    !model.savedProforma &&
    !(model.sourceType === "proforma" && model.proformaId) &&
    model.canCreate("POST", "/api/supplier-profit-check/save-proforma") && (
      <Button
        onClick={() => {
          if (model.itemsWithQty.length === 0) {
            model.toast({ title: t("supplierprofitcheck.enterQtyForAt"), variant: "destructive" });
            return;
          }
          model.setShowConfirmModal(true);
        }}
        disabled={model.itemsWithQty.length === 0}
        className="bg-amber-500 text-white shrink-0"
        data-testid="button-create-proforma"
      >
        <Save className="w-4 h-4 me-2" />{" "}
        {tNode("supplierprofitcheck.createProforma", { count: model.itemsWithQty.length })}
      </Button>
    );
  const headerActions = (
    <>
      {model.supplierId && model.canCreate("POST", "/api/supplier-profit-check/add-stock-item") && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => model.setShowAddItemDialog(true)}
          className="shrink-0"
          data-testid="button-add-item"
        >
          <Plus className="w-4 h-4 me-1.5" /> {t("supplierprofitcheck.addItem")}
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={() => model.importFileRef.current?.click()}
        className="shrink-0"
        data-testid="button-import-excel"
        title={t("supplierprofitcheck.importItemCodesFrom")}
      >
        <FileSpreadsheet className="w-4 h-4 me-1.5" /> {t("supplierprofitcheck.importExcel")}
      </Button>
      {model.importedRows.length > 0 && <ClearImportedItemsButton model={model} />}
      {renderButton()}
      {model.loaded && model.savedProforma && (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={voidAsync(model.handleExportSupplier)}
            data-testid="button-export-supplier-bar"
          >
            <Download className="w-4 h-4 me-1.5" /> {t("supplierprofitcheck.supplierExcel")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={voidAsync(model.handleExportInternal)}
            data-testid="button-export-internal-bar"
          >
            <FileText className="w-4 h-4 me-1.5" /> {t("supplierprofitcheck.analysisExcel")}
          </Button>
        </>
      )}
    </>
  );

  return (
    <>
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {saveStatus}
          <WorkspaceActions className="ms-auto">{headerActions}</WorkspaceActions>
        </div>
      ) : (
        <PageHeader
          title={t("supplierprofitcheck.supplierProfitCheck")}
          subtitle={t("supplierprofitcheck.analyzeItemProfitabilityBefore")}
          icon={<BarChart2 className="h-5 w-5 text-warning-soft-foreground" />}
          meta={saveStatus}
        >
          {headerActions}
        </PageHeader>
      )}
      <HiddenFileInput
        ref={model.importFileRef}
        aria-label={t("supplierprofitcheck.importExcel")}
        accept=".xlsx,.xls,.csv"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void model.handleExcelFile(file);
            event.target.value = "";
          }
        }}
      />

      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-5 py-4 space-y-4">
          {/* Phones: one full-width control per row. */}
          <div className="flex flex-wrap gap-4 items-end max-sm:flex-col max-sm:items-stretch max-sm:gap-3 max-sm:**:[[role=combobox]]:w-full max-sm:[&_button]:w-full">
            <div className="space-y-1.5 min-w-[180px] flex-1">
              <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                {t("supplierprofitcheck.supplier")}
              </label>
              <Select
                value={model.supplierId}
                onValueChange={(value) => {
                  model.setSupplierId(value);
                  model.setOtwContainerIds([]);
                }}
              >
                <SelectTrigger aria-label={t("supplierprofitcheck.supplier")} data-testid="select-supplier">
                  <SelectValue placeholder={t("supplierprofitcheck.selectSupplier")} />
                </SelectTrigger>
                <SelectContent>
                  {model.suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={String(supplier.id)}>
                      {supplier.legalName || supplier.legal_name || supplier.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 shrink-0">
              <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                {t("supplierprofitcheck.salesDateRange")}
              </label>
              <PeriodFilter
                value={model.periodFilter}
                onChange={model.setPeriodFilter}
                hideCustomInputs
                data-testid="period-filter-sales"
              />
            </div>

            <div className="space-y-1.5 min-w-[160px] shrink-0">
              <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                {t("supplierprofitcheck.itemSource")}
              </label>
              <Select
                value={model.sourceType}
                onValueChange={(value) => {
                  model.setSourceType(value as ProfitSourceType);
                  model.setProformaId("");
                  model.setOtwContainerIds([]);
                }}
              >
                <SelectTrigger aria-label={t("supplierprofitcheck.itemSource")} data-testid="select-source-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("supplierprofitcheck.allSupplierItems")}</SelectItem>
                  <SelectItem value="proforma">{t("supplierprofitcheck.existingProforma")}</SelectItem>
                  <SelectItem value="otw_containers">{t("supplierprofitcheck.containersOtw")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {model.sourceType === "proforma" && (
              <div className="space-y-1.5 min-w-[160px] shrink-0">
                <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {t("supplierprofitcheck.selectProforma")}
                </label>
                <Select value={model.proformaId} onValueChange={model.setProformaId}>
                  <SelectTrigger aria-label={t("supplierprofitcheck.selectProforma")} data-testid="select-proforma">
                    <SelectValue placeholder={t("supplierprofitcheck.selectProforma2")} />
                  </SelectTrigger>
                  <SelectContent>
                    {model.proformas.map((proforma) => (
                      <SelectItem key={proforma.id} value={String(proforma.id)}>
                        {proforma.reference}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5 min-w-[180px] shrink-0">
              <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <MapPin className="w-3 h-3" /> {t("supplierprofitcheck.sellPriceSource")}
              </label>
              <Select
                value={model.sellPriceSource}
                onValueChange={(value) => {
                  model.setSellPriceSource(value as SellPriceSource);
                  if (value === "location_group" && model.locationGroups.length > 0)
                    model.setSelectedLocationId(String(model.locationGroups[0].id));
                  else model.setSelectedLocationId("");
                }}
              >
                <SelectTrigger
                  aria-label={t("supplierprofitcheck.sellPriceSource")}
                  data-testid="select-sell-price-source"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="avg">{t("supplierprofitcheck.averageSellPrice")}</SelectItem>
                  <SelectItem value="location_group">{t("supplierprofitcheck.locationGroupPrice")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {model.sellPriceSource === "location_group" && (
              <div className="space-y-1.5 min-w-[180px] shrink-0">
                <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {t("supplierprofitcheck.locationGroup")}
                </label>
                {model.locationGroups.length === 0 ? (
                  <div className="h-9 flex items-center px-3 rounded-md border text-xs text-muted-foreground">
                    {t("supplierprofitcheck.noGroupsConfigured")}
                  </div>
                ) : (
                  <Select value={model.selectedLocationId} onValueChange={model.setSelectedLocationId}>
                    <SelectTrigger
                      aria-label={t("supplierprofitcheck.locationGroup")}
                      data-testid="select-location-group"
                    >
                      <SelectValue placeholder={t("supplierprofitcheck.selectGroup")} />
                    </SelectTrigger>
                    <SelectContent>
                      {model.locationGroups.map((group) => (
                        <SelectItem key={group.id} value={String(group.id)}>
                          {group.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            )}
          </div>

          {model.sourceType === "otw_containers" && <OtwContainerPicker model={model} />}
        </div>
      </div>

      {model.loaded && <LandingCharges model={model} />}
      {model.loaded && <ProfitSummary model={model} />}
      {model.savedProforma && <SavedProformaBanner model={model} />}
    </>
  );
}

function renderAutosaveStatus(model: { autosaveStatus: "idle" | "error" | "saving" | "saved" }) {
  return (
    model.autosaveStatus !== "idle" && (
      <span
        className={`flex items-center gap-1.5 text-xs shrink-0 ${model.autosaveStatus === "saving" ? "text-muted-foreground" : model.autosaveStatus === "saved" ? "text-success-soft-foreground" : "text-destructive"}`}
      >
        {model.autosaveStatus === "saving" && <Loader2 className="w-3 h-3 animate-spin" />}
        {model.autosaveStatus === "saved" && <CheckCircle className="w-3 h-3" />}
        {model.autosaveStatus === "saving" ? (
          <SupplierprofitcheckMessage k="supplierprofitcheck.saving2" />
        ) : model.autosaveStatus === "saved" ? (
          <SupplierprofitcheckMessage k="supplierprofitcheck.saved" />
        ) : (
          <SupplierprofitcheckMessage k="supplierprofitcheck.saveFailed" />
        )}
      </span>
    )
  );
}
