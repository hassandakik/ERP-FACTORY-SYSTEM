import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { HeaderSelection, HeaderValue } from "@shared/columnHeaderFilters";
import {
  trackingColumnContract,
  trackingColumnFields,
  trackingColumnKinds,
  trackingColumnLabels,
  trackingColumnValues,
  trackingQuickExportFields,
  type TrackingColumnField,
} from "@shared/trackingColumnHeaders";
import type { EnrichedContainerRow, OtwColId } from "./gitContainerTypes";
import { gitContainersText } from "@/i18n/catalog/git-containers";

const visibility: Record<Exclude<TrackingColumnField, "container">, OtwColId> = {
  supplier: "supplier",
  company: "company",
  shopName: "shopName",
  eta: "eta",
  cost: "cost",
  freight: "freight",
  truck: "truckNo",
  location: "location",
  borderDate: "borderDate",
  maxOffload: "maxOffload",
  delayed: "delayed",
  docs: "docs",
  docsSent: "docsSent",
  transporter: "transporter",
  transportFee: "transportFee",
  agent: "agent",
  dutyFee: "dutyFee",
  notes: "notes",
  blDocs: "blDocs",
};

/** The heading of a tracking column in the interface language. */
function trackingColumnLabel(field: TrackingColumnField) {
  if (field === "cost") return gitContainersText("git-containers.cost");
  if (field === "maxOffload") return gitContainersText("git-containers.maxOffload");
  if (field === "dutyFee") return gitContainersText("git-containers.duty");
  return trackingColumnLabels[field];
}

export function visibleTrackingHeaderFields(colVis: Record<OtwColId, boolean>) {
  return trackingColumnFields.filter((field) => field === "container" || colVis[visibility[field]]);
}

export function TrackingColumnFilter({
  field,
  query,
  scope,
  queryUrl,
  onChange,
  surface,
}: {
  field: TrackingColumnField;
  query: string | null;
  scope: string;
  queryUrl: string;
  onChange: (query: string | null) => void;
  surface: "desktop" | "mobile";
}) {
  const filters = trackingColumnContract.parse(query ?? undefined) ?? trackingColumnContract.empty;
  const save = (next: typeof filters) => {
    if (!trackingColumnContract.fits(next)) return gitContainersText("git-containers.tooManyCheckedValues");
    onChange(trackingColumnContract.encode(next));
  };
  return (
    <ColumnFilterMenu
      label={trackingColumnLabel(field)}
      trigger={<span className={surface === "desktop" ? "text-white" : undefined}>{trackingColumnLabel(field)}</span>}
      testId={`tracking-column-${surface}-${field}`}
      selection={filters.filters[field]}
      condition={{
        kind: trackingColumnKinds[field],
        current: filters.conditions?.[field],
        save: (condition) => {
          const next = {
            ...filters,
            filters: { ...filters.filters },
            conditions: { ...filters.conditions, [field]: condition },
          };
          delete next.filters[field];
          return save(next);
        },
      }}
      sort={filters.sort?.field === field ? filters.sort.direction : undefined}
      onApply={(selection?: HeaderSelection) => {
        const next = { ...filters, filters: { ...filters.filters }, conditions: { ...filters.conditions } };
        delete next.conditions[field];
        if (selection) next.filters[field] = selection;
        else delete next.filters[field];
        return save(next);
      }}
      onSort={(direction) => save({ ...filters, sort: direction ? { field, direction } : undefined })}
      queryKey={["tracking-header-facet", scope, queryUrl, field]}
      loadOptions={(search, offset, signal) => {
        const [path, existing = ""] = queryUrl.split("?", 2);
        const params = new URLSearchParams(existing);
        params.set("headerField", field);
        params.set("headerSearch", search);
        params.set("headerOffset", String(offset));
        return fetchContinuousJson<{ values: HeaderValue[]; nextOffset: number | null }>(`${path}?${params}`, {
          signal,
          fallbackError: gitContainersText("git-containers.couldNotLoadColumn"),
        });
      }}
    />
  );
}

export function TrackingRowsExport({
  rows,
  fields,
  ready,
  allCompanies,
}: {
  rows: EnrichedContainerRow[];
  fields: readonly TrackingColumnField[];
  ready: boolean;
  allCompanies: boolean;
}) {
  // RowsExportMenu checks export permission in the active company only.
  if (allCompanies) return null;
  return (
    <RowsExportMenu
      title={gitContainersText("git-containers.containersOtw")}
      resource="erp.containers"
      rows={rows}
      columns={fields
        .filter((field) => trackingQuickExportFields.includes(field))
        .map((field) => ({
          header: trackingColumnLabel(field),
          type: "text" as const,
          value: trackingColumnValues[field],
        }))}
      disabled={!ready}
      data-testid="button-export-tracking-header-rows"
    />
  );
}
