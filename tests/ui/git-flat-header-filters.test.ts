import { describe, expect, it } from "vitest";
import { gitDetailTotals, gitFlatKinds, gitFlatValues } from "@/pages/git-mockup/gitFlatHeaders";
import { isCompleteGitReport } from "@/pages/git-mockup/gitReportScope";
import type { EnrichedContainerApi } from "@/pages/git-mockup/types";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";

function row(id: number, fields: Partial<EnrichedContainerApi> = {}): EnrichedContainerApi {
  return {
    id,
    companyId: 19,
    companyName: "Zambia",
    containerNumber: `CTR-${id}`,
    supplierId: 1,
    supplierName: null,
    supplierCode: null,
    status: "At Port",
    importDate: "2026-12-01",
    grandTotal: "10.25",
    itemName: null,
    shopName: null,
    eta: "2026-12-21",
    etaSource: null,
    transporter: null,
    transportFee: null,
    numberPlate: null,
    trackingLocation: null,
    borderDate: null,
    offloadDate: null,
    agent: null,
    dutyFee: null,
    docReceived: false,
    trackingDescription: null,
    docsSentDate: null,
    freightStatus: null,
    trackingLink: null,
    maxOffloadDate: null,
    daysDelayed: null,
    docsReadyNotSent: false,
    isOverdue: false,
    ...fields,
  };
}

describe("GIT Detail flat table header filters", () => {
  it("finds a late match in the complete authorized report and preserves displayed totals", () => {
    const last = row(520, {
      companyId: 7,
      companyName: "Linked source",
      eta: "2026-12-20",
      docReceived: true,
      transportFee: "3.75",
      dutyFee: "2.25",
    });
    const source = [...Array.from({ length: 519 }, (_, i) => row(i + 1)), last];
    expect(
      isCompleteGitReport(
        { asOf: "t", mode: "single", companyId: 19, companyName: "Zambia", total: 520, containers: source },
        "session",
        19
      )
    ).toBe(true);
    const rows = applyLoadedColumnHeaders(
      source,
      {
        filters: { docs: { mode: "include", values: ["Yes"] } },
        conditions: { eta: { operator: "equals", value: "2026-12-20" } },
      },
      gitFlatValues,
      gitFlatKinds
    );
    expect(rows.map((x) => x.id)).toEqual([520]);
    expect(gitDetailTotals(rows)).toEqual({ amount: 10.25, fee: 3.75, duty: 2.25 });
    expect(gitDetailTotals(source).amount).toBe(5330);
  });

  it("separates blank dates and trucks and sorts ISO dates chronologically", () => {
    const source = [
      row(1, { eta: null }),
      row(2, { eta: "2026-12-31", numberPlate: "T002" }),
      row(3, { eta: "2027-01-01" }),
      row(4, { eta: "2026-02-30" }),
    ];
    expect(loadedColumnFacet(source, { filters: {} }, gitFlatValues, "eta", gitFlatKinds)).toEqual([
      "2026-12-31",
      "2027-01-01",
      null,
    ]);
    expect(
      applyLoadedColumnHeaders<EnrichedContainerApi, keyof typeof gitFlatValues>(
        source,
        { filters: { truck: { mode: "include", values: [null] } }, sort: { field: "eta", direction: "desc" } },
        gitFlatValues,
        gitFlatKinds
      ).map((x) => x.id)
    ).toEqual([3, 1, 4]);
  });

  it("refuses mismatched or incomplete reports before presenting rows or facet options", () => {
    const data = {
      asOf: "t",
      mode: "single" as const,
      companyId: 19,
      companyName: "Zambia",
      total: 1,
      containers: [row(1)],
    };
    expect(isCompleteGitReport(data, "session", 20)).toBe(false);
    expect(isCompleteGitReport(data, "all", 19)).toBe(false);
    expect(isCompleteGitReport({ ...data, total: 2 }, "session", 19)).toBe(false);
    expect(isCompleteGitReport({ ...data, hasMore: true }, "session", 19)).toBe(false);
    expect(isCompleteGitReport({ asOf: "t", mode: "all", total: 1, containers: data.containers }, "all", 19)).toBe(
      true
    );
  });
});
