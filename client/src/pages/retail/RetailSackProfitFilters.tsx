import { useState } from "react";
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

type Props = {
  applied: ProfitFilters;
  assignedLocationId?: number | null;
  suppliers: SackProfitGroup[];
  baleTypes: SackProfitGroup[];
  locations: Location[];
  onApply: (filters: ProfitFilters) => void;
};

type FilterProps = { draft: ProfitFilters; change: (key: ProfitFilterKey, value: string) => void };

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
export function RetailSackProfitFilters({
  applied,
  assignedLocationId,
  suppliers,
  baleTypes,
  locations,
  onApply,
}: Props) {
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
      className="space-y-3 rounded-lg border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const reason = profitFilterError(draft);
        if (reason) return setError(reason);
        onApply(draft);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm">
          <Search className="h-4 w-4" />
          Apply filters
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
          Clear filters
        </Button>
        {dirty && <span className="text-sm text-muted-foreground">Filter changes haven’t been applied.</span>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

function SupplierFilter({ draft, suppliers, change }: FilterProps & Pick<Props, "suppliers">) {
  return (
    <label className="grid gap-1 text-sm">
      Supplier
      <select
        className={selectClass}
        value={draft.supplierId}
        onChange={(event) => change("supplierId", event.target.value)}
      >
        <option value="">All suppliers</option>
        {draft.supplierId && !suppliers.some((s) => s.key === draft.supplierId) && (
          <option value={draft.supplierId}>Supplier #{draft.supplierId}</option>
        )}
        {suppliers.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </select>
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
  return (
    <label className="grid gap-1 text-sm">
      Bale type
      <select
        className={selectClass}
        value={draft.baleTypeMissing ? "missing" : draft.baleType ? "name:" + draft.baleType : ""}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">All bale types</option>
        {draft.baleType && !baleTypes.some((b) => b.key === draft.baleType) && (
          <option value={"name:" + draft.baleType}>{draft.baleType}</option>
        )}
        {draft.baleTypeMissing && !baleTypes.some((b) => !b.key) && <option value="missing">Unspecified</option>}
        {baleTypes.map((b) => (
          <option key={b.key} value={b.key ? "name:" + b.key : "missing"}>
            {b.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function LocationFilter({
  draft,
  locations,
  assignedLocationId,
  change,
}: FilterProps & Pick<Props, "locations" | "assignedLocationId">) {
  return (
    <label className="grid gap-1 text-sm">
      Location
      <select
        className={selectClass}
        disabled={Boolean(assignedLocationId)}
        value={draft.locationId}
        onChange={(event) => change("locationId", event.target.value)}
      >
        {!assignedLocationId && <option value="">All locations</option>}
        {draft.locationId && !locations.some((l) => String(l.id) === draft.locationId) && (
          <option value={draft.locationId}>Location #{draft.locationId}</option>
        )}
        {locations
          .filter((l) => !assignedLocationId || l.id === assignedLocationId)
          .map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
      </select>
    </label>
  );
}

function AdditionalFields({ draft, change }: FilterProps) {
  const field = (key: ProfitFilterKey, label: string, type: "text" | "date" | "number" = "text", step?: string) => (
    <label className="grid gap-1 text-sm">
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
    <details>
      <summary className="cursor-pointer text-sm font-medium">Item, date, quantity and price filters</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {field("articleCode", "Article code")}
        {field("category", "Item category")}
        {field("importFrom", "Import from", "date")}
        {field("importTo", "Import through", "date")}
        {field("offloadFrom", "First offload from", "date")}
        {field("offloadTo", "First offload through", "date")}
        {field("minQuantity", "Min. remaining quantity", "number", "1")}
        {field("maxQuantity", "Max. remaining quantity", "number", "1")}
        {field("minPrice", "Min. intake selling price (USD)", "number", "any")}
        {field("maxPrice", "Max. intake selling price (USD)", "number", "any")}
      </div>
    </details>
  );
}

function SearchFilter({ draft, change }: FilterProps) {
  return (
    <label className="grid gap-1 text-sm">
      Search
      <Input
        type="search"
        placeholder="Sack, item, SKU or barcode"
        value={draft.search}
        maxLength={191}
        onChange={(event) => change("search", event.target.value)}
      />
    </label>
  );
}
