import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { ErpNativeSelect } from "@/erp-core/ErpNativeSelect";
import {
  retailFilterActions,
  retailFilterField,
  retailFilterPanel,
  retailFilterSelect,
} from "./RetailReportPresentation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { SackProfitGroup } from "@shared/retailSackProfitability";
import type { Location } from "./retailInventoryTypes";
import {
  profitFilterError,
  readProfitFilters,
  type ProfitFilterKey,
  type ProfitFilters,
} from "./retailSackProfitabilityFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

type Props = {
  applied: ProfitFilters;
  assignedLocationId?: number | null;
  suppliers: SackProfitGroup[];
  baleTypes: SackProfitGroup[];
  locations: Location[];
  onApply: (filters: ProfitFilters) => void;
};

type FilterProps = { draft: ProfitFilters; change: (key: ProfitFilterKey, value: string) => void };

export function RetailSackProfitFilters({
  applied,
  assignedLocationId,
  suppliers,
  baleTypes,
  locations,
  onApply,
}: Props) {
  const { t } = useModuleTranslation(retailCatalog);

  const [draft, setDraft] = useState(applied);
  const [error, setError] = useState("");
  const change = (key: ProfitFilterKey, value: string) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setError("");
  };
  const filtered = Object.entries(applied).some(
    ([key, value]) => value && !(assignedLocationId && key === "locationId")
  );
  const dirty = Object.entries(draft).some(([key, value]) => value !== applied[key as ProfitFilterKey]);
  return (
    <form
      className={retailFilterPanel}
      onSubmit={(event) => {
        event.preventDefault();
        const reason = profitFilterError(draft);
        if (reason) return setError(reason);
        onApply(draft);
      }}
    >
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SearchFilter draft={draft} change={change} />
        <SupplierFilter draft={draft} suppliers={suppliers} change={change} />
        <BaleTypeFilter
          draft={draft}
          baleTypes={baleTypes}
          onChange={(value) => {
            setDraft((previous) => ({
              ...previous,
              baleTypeMissing: value === "missing" ? "true" : "",
              baleType: value.startsWith("name:") ? value.slice(5) : "",
            }));
            setError("");
          }}
        />
        <LocationFilter draft={draft} locations={locations} assignedLocationId={assignedLocationId} change={change} />
      </div>
      <AdditionalFields draft={draft} change={change} />
      <div className={retailFilterActions}>
        <Button type="submit" size="sm">
          <Search className="h-4 w-4" />
          {t("retail.retailSackProfitFilters.applyFilters")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!filtered && !dirty}
          onClick={() => {
            const empty = readProfitFilters(new URLSearchParams(), assignedLocationId);
            setDraft(empty);
            setError("");
            onApply(empty);
          }}
        >
          {t("retail.retailSackProfitFilters.clearFilters")}
        </Button>
        {dirty && (
          <span className="text-sm text-muted-foreground">
            {t("retail.retailSackProfitFilters.filterChangesHavenTBeenApplied")}
          </span>
        )}
      </div>
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
    </form>
  );
}

function SupplierFilter({ draft, suppliers, change }: FilterProps & Pick<Props, "suppliers">) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <label className={retailFilterField}>
      {t("retail.retailSackProfitFilters.supplier")}
      <ErpNativeSelect
        className={retailFilterSelect}
        value={draft.supplierId}
        onChange={(event) => change("supplierId", event.target.value)}
      >
        <option value="">{t("retail.retailSackProfitFilters.allSuppliers")}</option>
        {draft.supplierId && !suppliers.some((s) => s.key === draft.supplierId) && (
          <option value={draft.supplierId}>{t("retail.profitFilters.supplierNumber", { id: draft.supplierId })}</option>
        )}
        {suppliers.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </ErpNativeSelect>
    </label>
  );
}

function BaleTypeFilter({
  draft,
  baleTypes,
  onChange,
}: {
  draft: ProfitFilters;
  baleTypes: SackProfitGroup[];
  onChange: (selection: string) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <label className={retailFilterField}>
      {t("retail.retailSackProfitFilters.baleType")}
      <ErpNativeSelect
        className={retailFilterSelect}
        value={draft.baleTypeMissing ? "missing" : draft.baleType ? "name:" + draft.baleType : ""}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t("retail.retailSackProfitFilters.allBaleTypes")}</option>
        {draft.baleType && !baleTypes.some((b) => b.key === draft.baleType) && (
          <option value={"name:" + draft.baleType}>{draft.baleType}</option>
        )}
        {draft.baleTypeMissing && !baleTypes.some((b) => !b.key) && (
          <option value="missing">{t("retail.retailSackProfitFilters.unspecified")}</option>
        )}
        {baleTypes.map((b) => (
          <option key={b.key} value={b.key ? "name:" + b.key : "missing"}>
            {b.label}
          </option>
        ))}
      </ErpNativeSelect>
    </label>
  );
}

function LocationFilter({
  draft,
  locations,
  assignedLocationId,
  change,
}: FilterProps & Pick<Props, "locations" | "assignedLocationId">) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <label className={retailFilterField}>
      {t("retail.retailSackProfitFilters.location")}
      <ErpNativeSelect
        className={retailFilterSelect}
        disabled={Boolean(assignedLocationId)}
        value={draft.locationId}
        onChange={(event) => change("locationId", event.target.value)}
      >
        {!assignedLocationId && <option value="">{t("retail.retailSackProfitFilters.allLocations")}</option>}
        {draft.locationId && !locations.some((l) => String(l.id) === draft.locationId) && (
          <option value={draft.locationId}>{t("retail.profitFilters.locationNumber", { id: draft.locationId })}</option>
        )}
        {locations
          .filter((l) => !assignedLocationId || l.id === assignedLocationId)
          .map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
      </ErpNativeSelect>
    </label>
  );
}

function AdditionalFields({ draft, change }: FilterProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const field = (key: ProfitFilterKey, label: string, type: "text" | "date" | "number" = "text", step?: string) => (
    <label className={retailFilterField}>
      {label}
      <Input
        type={type}
        value={draft[key]}
        min={type === "number" ? 0 : undefined}
        step={step}
        onChange={(event) => change(key, event.target.value)}
      />
    </label>
  );
  return (
    <details className="rounded-lg border bg-muted/20 p-3">
      <summary className="cursor-pointer text-sm font-medium">
        {t("retail.retailSackProfitFilters.itemDateQuantityAndPriceFilters")}
      </summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {field("articleCode", t("retail.articleCode"))}
        {field("category", t("retail.itemCategory"))}
        {field("importFrom", t("retail.importFrom"), "date")}
        {field("importTo", t("retail.importThrough"), "date")}
        {field("offloadFrom", t("retail.firstOffloadFrom"), "date")}
        {field("offloadTo", t("retail.firstOffloadThrough"), "date")}
        {field("minQuantity", t("retail.minRemainingQuantity"), "number", "1")}
        {field("maxQuantity", t("retail.maxRemainingQuantity"), "number", "1")}
        {field("minPrice", t("retail.minIntakeSellingPrice"), "number", "any")}
        {field("maxPrice", t("retail.maxIntakeSellingPrice"), "number", "any")}
      </div>
    </details>
  );
}

function SearchFilter({ draft, change }: FilterProps) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <label className={retailFilterField}>
      {t("retail.retailSackProfitFilters.search")}
      <Input
        type="search"
        placeholder={t("retail.retailSackProfitFilters.sackItemSkuOrBarcode")}
        value={draft.search}
        maxLength={191}
        onChange={(event) => change("search", event.target.value)}
      />
    </label>
  );
}
