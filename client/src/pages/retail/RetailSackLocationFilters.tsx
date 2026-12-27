import { CodeLabel } from "@/components/CodeLabel";
import { ErrorText } from "@/components/error-help/ErrorText";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { LocationInventoryView, Status } from "./useRetailSackLocationInventory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailText, retailCatalog } from "@/i18n/catalog/retail";
import { ErpNativeSelect } from "@/erp-core/ErpNativeSelect";
import { retailFilterField, retailFilterSelect } from "./RetailReportPresentation";
import { type Location } from "@/pages/retail/retailInventoryTypes";

export function StockFilters({ view }: { view: LocationInventoryView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { draft, set, locations, suppliers, supplierName, data } = view;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <CurrentLocationSection draft={draft} set={set} locations={locations} />
      <StatusFilter view={view} />
      <label className={retailFilterField}>
        {t("retail.retailSackLocationFilters.supplier")}
        <ErpNativeSelect
          className={retailFilterSelect}
          value={draft.supplierId}
          onChange={(e) => set({ supplierId: e.target.value })}
        >
          <option value="">{t("retail.retailSackLocationFilters.allSuppliers")}</option>
          {suppliers.data?.map((s) => (
            <option key={s.id} value={s.id}>
              {supplierName(s.id)}
            </option>
          ))}
        </ErpNativeSelect>
      </label>
      <label className={retailFilterField}>
        {t("retail.retailSackLocationFilters.exactSackReference")}
        <Input
          maxLength={191}
          value={draft.sackReference}
          placeholder={t("retail.retailSackLocationFilters.originalReferenceOrSackId")}
          onChange={(e) => set({ sackReference: e.target.value, sackId: "", sackIds: "" })}
        />
      </label>
      <label className={retailFilterField + " sm:col-span-2"}>
        {t("retail.retailSackLocationFilters.findItemSkuOrBarcode")}
        <Input value={draft.search} maxLength={240} onChange={(e) => set({ search: e.target.value })} />
      </label>
      {(["category", "brand", "size", "color"] as const).map((field) => {
        const values = [...new Set([...(data?.facets[field] ?? []), draft[field]].filter(Boolean))];
        return (
          <label className={retailFilterField + " capitalize"} key={field}>
            <CodeLabel code={field} />
            <ErpNativeSelect
              className={retailFilterSelect}
              value={draft[field]}
              onChange={(e) => set({ [field]: e.target.value })}
            >
              <option value="">
                {t("retail.retailSackLocationFilters.all")}{" "}
                {field === "category" ? t("retail.categories") : field + "s"}
              </option>
              {values.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </ErpNativeSelect>
          </label>
        );
      })}
    </div>
  );
}

function CurrentLocationSection({
  draft,
  set,
  locations,
}: {
  draft: {
    sackId: string;
    sackIds: string;
    sackReference: string;
    locationId: string;
    supplierId: string;
    search: string;
    status: Status;
    category: string;
    brand: string;
    size: string;
    color: string;
  };
  set: LocationInventoryView["set"];
  locations: Location[];
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <label className={retailFilterField}>
      {t("retail.retailSackLocationFilters.currentLocation")}
      <ErpNativeSelect
        className={retailFilterSelect}
        value={draft.locationId}
        onChange={(e) => set({ locationId: e.target.value })}
      >
        <option value="">{t("retail.retailSackLocationFilters.allLocations")}</option>
        {locations.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
            {l.active === false ? ` ${t("retail.inactive")}` : ""}
          </option>
        ))}
      </ErpNativeSelect>
    </label>
  );
}

export function SackSelectionFilter({ view }: { view: LocationInventoryView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { optionSearch, setOptionSearch, setOptionOffset, draftIds, options, setSackLabels, set, optionOffset } = view;

  return (
    <div className="min-w-0 space-y-3 rounded-lg border bg-muted/20 p-3">
      <p className="text-sm font-medium">{t("retail.retailSackLocationFilters.filterBySubmittedSacks")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-0 sm:max-w-xs"
          value={optionSearch}
          maxLength={191}
          placeholder={t("retail.retailSackLocationFilters.searchSackReferences")}
          onChange={(e) => {
            setOptionSearch(e.target.value);
            setOptionOffset(0);
          }}
        />
        <ErpNativeSelect
          className={retailFilterSelect + " sm:max-w-md"}
          value=""
          aria-label={t("retail.retailSackLocationFilters.addASackToTheFilter")}
          disabled={draftIds.length >= 200}
          onChange={(e) => {
            const id = e.target.value;
            if (!id || draftIds.includes(id)) return;
            const choice = options.data?.rows.find((s) => String(s.id) === id);
            if (choice) setSackLabels((previous) => ({ ...previous, [id]: choice.reference }));
            set({ sackId: "", sackIds: [...draftIds, id].join(","), sackReference: "" });
          }}
        >
          <option value="">{t("retail.retailSackLocationFilters.addASack")}</option>
          {options.data?.rows.map((s) => (
            <option value={s.id} key={s.id} disabled={draftIds.includes(String(s.id))}>
              {s.reference} · {s.code}
            </option>
          ))}
        </ErpNativeSelect>
        <Button
          size="sm"
          variant="outline"
          disabled={!optionOffset}
          onClick={() => setOptionOffset(Math.max(0, optionOffset - 50))}
        >
          {t("retail.retailSackLocationFilters.previousSacks")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={options.data?.nextOffset == null}
          onClick={() => setOptionOffset(options.data?.nextOffset ?? 0)}
        >
          {t("retail.retailSackLocationFilters.nextSacks")}
        </Button>
      </div>
      <SelectedSackFilters view={view} />
      {options.isError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("retail.retailSackLocationFilters.sackOptionsUnavailableEnterTheExact")}
        </ErrorText>
      )}
    </div>
  );
}

function StatusFilter({ view }: { view: LocationInventoryView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { draft, set } = view;
  return (
    <label className={retailFilterField}>
      {t("retail.retailSackLocationFilters.stockStatus")}
      <ErpNativeSelect
        className={retailFilterSelect}
        value={draft.status}
        onChange={(e) => set({ status: e.target.value as Status })}
      >
        <option value="remaining">{t("retail.retailSackLocationFilters.remainingStock")}</option>
        <option value="receiving">{t("retail.retailSackLocationFilters.receivingOnly")}</option>
        <option value="available">{t("retail.retailSackLocationFilters.availableOnly")}</option>
        <option value="in_transit">{t("retail.retailSackLocationFilters.inTransit")}</option>
        <option value="all">{t("retail.retailSackLocationFilters.allStatusesHistory")}</option>
        <option value="sold">{t("retail.retailSackLocationFilters.soldHistory")}</option>
        <option value="discarded">{t("retail.retailSackLocationFilters.discardedHistory")}</option>
      </ErpNativeSelect>
    </label>
  );
}

function SelectedSackFilters({ view }: { view: LocationInventoryView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { draftIds, sackLabels, options, set } = view;
  return (
    !!draftIds.length && (
      <div
        className="flex flex-wrap items-center gap-2"
        aria-label={t("retail.retailSackLocationFilters.sacksInFilter")}
      >
        {draftIds.map((id) => {
          const label =
            sackLabels[id] ??
            options.data?.rows.find((s) => String(s.id) === id)?.reference ??
            retailText("retail.sackId", { id });
          return (
            <Button
              key={id}
              size="sm"
              variant="outline"
              aria-label={retailText("retail.removeLabelFromFilter", { label })}
              onClick={() => set({ sackId: "", sackIds: draftIds.filter((value) => value !== id).join(",") })}
            >
              {label} ×
            </Button>
          );
        })}
        <Button size="sm" variant="ghost" onClick={() => set({ sackId: "", sackIds: "" })}>
          {t("retail.retailSackLocationFilters.clearSackFilter")}
        </Button>
      </div>
    )
  );
}
