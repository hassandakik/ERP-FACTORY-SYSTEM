import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";
import { saveOfflinePreparationSelections } from "@/lib/offline/offlinePreparationSelections";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import {
  usePagedPreparationDraft,
  useDirectoryPreparationDraft,
  useSalesPreparationDraft,
  useInventoryReportPreparationDraft,
  useDetailPreparationDraft,
  usePreparationReadiness,
} from "./offlinePreparationDrafts";
import { PagedPreparationFields, DaybookTailPreparationFields } from "./OfflinePreparationPagedFields";
import { DirectoryPreparationFields } from "./OfflinePreparationDirectoryFields";
import { SalesPreparationFields } from "./OfflinePreparationSalesFields";
import { InventoryReportPreparationFields } from "./OfflinePreparationInventoryReportFields";
import { DetailPreparationFields } from "./OfflinePreparationDetailFields";

export function OfflinePreparationScopeSelector({ disabled }: { disabled: boolean }) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  const [saved, setSaved] = useState(false);
  const paged = usePagedPreparationDraft();
  const directory = useDirectoryPreparationDraft();
  const sales = useSalesPreparationDraft();
  const inventoryreport = useInventoryReportPreparationDraft();
  const detail = useDetailPreparationDraft();
  const readiness = usePreparationReadiness();
  const persist = () => {
    const actor = getVerifiedOfflineReadScope();
    if (!actor) return setSaved(false);
    try {
      saveOfflinePreparationSelections(actor, ...paged.serialize(), {
        ...directory.serialize(),
        ...sales.serialize(),
        ...inventoryreport.serialize(),
        ...detail.serialize(),
      });
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };
  const inventory = paged.inventory[0];
  const { inventoryReady } = readiness;
  return (
    <section
      className="rounded-md border p-3 space-y-3"
      aria-label={t("offline-workspace.offlinePreparationScopeSelector.chooseOfflineDataScope")}
    >
      <ChooseBoundedDataToPrepareSection />
      <PagedPreparationFields model={paged} disabled={disabled} readiness={readiness} setSaved={setSaved} />
      <fieldset className="space-y-2 rounded border p-2">
        <legend className="px-1 text-xs font-medium">
          {t("offline-workspace.offlinePreparationScopeSelector.completeAuthorizedDirectories")}
        </legend>
        <DirectoryPreparationFields model={directory} disabled={disabled} readiness={readiness} setSaved={setSaved} />
        <SalesPreparationFields model={sales} disabled={disabled} readiness={readiness} setSaved={setSaved} />
        <InventoryReportPreparationFields
          model={inventoryreport}
          disabled={disabled}
          readiness={readiness}
          setSaved={setSaved}
        />
        <DetailPreparationFields model={detail} disabled={disabled} readiness={readiness} setSaved={setSaved} />
      </fieldset>
      {inventory.enabled && (
        <p className="text-xs text-muted-foreground">
          {inventoryReady ?? t("offline-workspace.inventoryScopeNotPrepared")}
        </p>
      )}
      <DaybookTailPreparationFields
        draft={paged.scope}
        disabled={disabled}
        daybookReady={readiness.daybookReady}
        setSaved={setSaved}
      />
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={persist}>
          {t("offline-workspace.offlinePreparationScopeSelector.savePreparationScope")}
        </Button>
        <span className="text-xs text-muted-foreground">
          {saved ? t("offline-workspace.exactPreparationScopeSaved") : ""}
        </span>
      </div>
    </section>
  );
}

function ChooseBoundedDataToPrepareSection() {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <div>
      <h4 className="text-sm font-semibold">
        {t("offline-workspace.offlinePreparationScopeSelector.chooseBoundedDataToPrepare")}
      </h4>
      <p className="text-xs text-muted-foreground">
        {t("offline-workspace.offlinePreparationScopeSelector.exactDatesAndFiltersStaySeparate")}
      </p>
    </div>
  );
}
