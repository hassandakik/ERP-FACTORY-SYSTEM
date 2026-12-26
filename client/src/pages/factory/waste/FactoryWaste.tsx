import { DeleteWasteEntryDialog } from "./DeleteWasteEntryDialog";
import { WasteEntryDialog } from "./WasteEntryDialog";
import { NavigablePeriodFilter } from "@/components/ui/navigable-period-filter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useFactoryWasteState } from "./useFactoryWasteState";
import { FactoryWasteCard } from "./FactoryWasteCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export default function FactoryWaste() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const {
    companyId,
    formatDisplayDate,
    recordChanges,
    canAddWaste,
    from,
    period,
    setPeriod,
    to,
    dialogOpen,
    setDialogOpen,
    setPendingDeleteId,
    pendingDeleteId,
    entryForm,
    wasteQuery,
    createMutation,
    deleteMutation,
  } = useFactoryWasteState();

  const totalWasteKg = wasteQuery.data ? wasteQuery.data.reduce((sum, entry) => sum + (entry.kgWaste || 0), 0) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <PageHeader title={t("factory-raw.factoryWaste")} subtitle={t("factory-raw.trackAndManageWaste")} />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <NavigablePeriodFilter scopeKey={`factory-waste:${companyId}`} value={period} onChange={setPeriod} />
          <RowsExportMenu
            title={t("factory-raw.factoryWaste")}
            rows={wasteQuery.data ?? []}
            columns={[
              { header: t("factory-raw.date"), value: (entry) => (entry.date ? formatDisplayDate(entry.date) : "—") },
              { header: t("factory-raw.type"), value: (entry) => entry.wasteType || "—" },
              { header: "KG", value: (entry) => entry.kgWaste, type: "number" },
              { header: t("factory-raw.reason"), value: (entry) => entry.reason || "—" },
              { header: t("factory-raw.mixBatch"), value: (entry) => entry.mixBatchId ?? "—" },
              { header: t("factory-raw.supplier"), value: (entry) => entry.supplierId ?? "—" },
              { header: t("factory-raw.container"), value: (entry) => entry.containerId ?? "—" },
            ]}
            footer={[factoryRawText("factory-raw.total"), null, totalWasteKg]}
            period={{ from, to }}
            resource="factory.production"
            className="self-end"
          />
        </div>
      </div>

      <div className="flex items-center justify-between flex-wrap gap-3">
        <Card className="min-w-[200px]">
          <CardHeader className="flex flex-row items-center justify-between gap-1 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("factory-raw.totalWasteKg")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold font-mono" data-testid="text-total-waste-kg">
              {wasteQuery.isLoading ? "..." : totalWasteKg.toFixed(2)}
            </div>
            <p className="text-xs text-muted-foreground">{t("factory-raw.inSelectedPeriod")}</p>
          </CardContent>
        </Card>

        {canAddWaste && (
          <WasteEntryDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            form={entryForm.form}
            saving={createMutation.isPending}
            onSave={(entry) => createMutation.mutateAsync(entry)}
          />
        )}
      </div>

      <FactoryWasteCard
        deleteMutation={deleteMutation}
        formatDisplayDate={formatDisplayDate}
        recordChanges={recordChanges}
        setPendingDeleteId={setPendingDeleteId}
        wasteQuery={wasteQuery}
      />

      {/* Delete Waste Entry Confirmation */}
      <DeleteWasteEntryDialog
        pendingDeleteId={pendingDeleteId}
        setPendingDeleteId={setPendingDeleteId}
        deleteMutation={deleteMutation}
      />
    </div>
  );
}
