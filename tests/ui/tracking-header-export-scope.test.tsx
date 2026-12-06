import { describe, expect, it } from "vitest";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { TrackingRowsExport } from "@/pages/git-containers/TrackingColumnFilters";
import type { EnrichedContainerRow } from "@/pages/git-containers/gitContainerTypes";

const activeCompanyRows = [{ containerNo: "LATE" }, { containerNo: "EARLY" }] as EnrichedContainerRow[];

describe("Tracking header export scope", () => {
  it("does not mount the selected-company permission gate for mixed-company rows", () => {
    const mixed = [...activeCompanyRows, { containerNo: "ANOTHER-COMPANY" } as EnrichedContainerRow];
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
