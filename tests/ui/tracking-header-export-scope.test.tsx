import { describe, expect, it } from "vitest";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import {
  TrackingColumnFilter,
  TrackingRowsExport,
  visibleTrackingHeaderFields,
} from "@/pages/git-containers/TrackingColumnFilters";
import type { EnrichedContainerRow, OtwColId } from "@/pages/git-containers/gitContainerTypes";

const activeCompanyRows = [{ containerNumber: "LATE" }, { containerNumber: "EARLY" }] as EnrichedContainerRow[];

describe("Tracking header export scope", () => {
  it("does not mount the selected-company permission gate for mixed-company rows", () => {
    const mixed = [...activeCompanyRows, { containerNumber: "ANOTHER-COMPANY" } as EnrichedContainerRow];
    expect(TrackingRowsExport({ rows: mixed, fields: ["container"], ready: true, allCompanies: true })).toBeNull();
  });

  it("keeps the existing export permission gate and row order for single-company data", () => {
    const result = TrackingRowsExport({
      rows: activeCompanyRows,
      fields: ["container"],
      ready: true,
      allCompanies: false,
    });
    expect(result?.type).toBe(RowsExportMenu);
    expect(result?.props.resource).toBe("erp.containers");
    expect(result?.props.rows).toBe(activeCompanyRows);
    expect(result?.props.disabled).toBe(false);
    expect(
      TrackingRowsExport({ rows: activeCompanyRows, fields: ["container"], ready: false, allCompanies: false })?.props
        .disabled
    ).toBe(true);
  });
});

it("only offers ETA when visible, and exports the exact date-only field unchanged", () => {
  expect(visibleTrackingHeaderFields({} as Record<OtwColId, boolean>)).not.toContain("eta");
  const fields = visibleTrackingHeaderFields({ eta: true } as Record<OtwColId, boolean>);
  expect(fields).toEqual(["container", "eta"]);
  const rows = [{ containerNumber: "X", eta: "2028-02-29" }] as EnrichedContainerRow[];
  const result = TrackingRowsExport({ rows, fields, ready: true, allCompanies: false });
  const etaColumn = result?.props.columns.find((column: { header: string }) => column.header === "ETA DAS");
  expect(etaColumn?.value(rows[0])).toBe("2028-02-29");
});

it("shares the typed condition across desktop and mobile and replaces checkbox selections on that column", () => {
  let query: string | null = '{"filters":{"eta":{"mode":"include","values":[null]}}}';
  const root = {
    field: "eta" as const,
    scope: "company1",
    queryUrl: "/api/git/containers",
    onChange: (next: string | null) => {
      query = next;
    },
  };
  const desktop = TrackingColumnFilter({ ...root, query, surface: "desktop" });
  expect(desktop.props.condition.kind).toBe("date");
  desktop.props.condition.save({ operator: "equals", value: "2028-02-29" });
  const mobile = TrackingColumnFilter({ ...root, query, surface: "mobile" });
  expect(mobile.props.condition.current).toEqual({ operator: "equals", value: "2028-02-29" });
  expect(mobile.props.selection).toBeUndefined();
  mobile.props.onApply();
  expect(query).toBeNull();
});

it("offers every visible OTW data field without broadening the quick-export projection", () => {
  const fields = visibleTrackingHeaderFields({
    supplier: true,
    company: true,
    shopName: true,
    eta: true,
    cost: true,
    freight: true,
    truckNo: true,
    location: true,
    borderDate: true,
    maxOffload: true,
    delayed: true,
    docs: true,
    docsSent: true,
    transporter: true,
    transportFee: true,
    agent: true,
    dutyFee: true,
    notes: true,
    blDocs: true,
  });
  expect(fields).toHaveLength(20);
  expect(fields).toContain("cost");
  expect(fields).toContain("dutyFee");
  const result = TrackingRowsExport({ rows: activeCompanyRows, fields, ready: true, allCompanies: false });
  expect(result?.props.columns.map((column: { header: string }) => column.header)).toEqual([
    "Container #",
    "Supplier",
    "ETA DAS",
    "Truck #",
    "Location",
  ]);
});
