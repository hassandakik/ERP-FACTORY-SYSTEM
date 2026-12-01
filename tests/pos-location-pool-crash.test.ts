import { readModuleFamily } from "../scripts/lib/readModuleFamily.mjs";
import { describe, expect, it } from "vitest";

function source(path: string): string {
  return readModuleFamily(new URL(`../${path}`, import.meta.url));
}

// The server-side checks (assigned-location authorization, database failures
// reaching Express, the net-profit concurrency limit, the lookup index) are
// exercised in tests/pos-location-pool-safety.test.ts.
describe("POS location database-pool crash protection", () => {
  it("binds assigned POS locations before the cashier screen renders", () => {
    const pos = source("client/src/pages/pos/POS.tsx");
    const queries = source("client/src/pages/pos/hooks/usePosQueries.ts");

    // Regression: /pos must never read an unbound posAssignedLocations variable.
    expect(pos).toContain("posAssignedLocations: assignedPosLocations = []");
    expect(pos).toContain("assignedPosLocations.length === 0");
    expect(pos).toContain("posAssignedLocations={assignedPosLocations}");
    expect(pos).not.toContain("posAssignedLocations={posAssignedLocations}");
    expect(queries).toContain("data: posAssignedLocations = []");
  });

  it("does not prefetch general ERP reference data for POS sessions", () => {
    const context = source("client/src/contexts/CompanyContext.tsx");

    // POS sessions must never prefetch heavy ERP reference data. The role is
    // threaded through every prefetch path so the `role === "POS"` early-return
    // guard always applies, including the initial company-restore path.
    expect(context).toContain('if (role === "POS") return;');
    expect(context).toContain("role: assignment.role");
    expect(context).toContain("prefetchReferenceData(company.id, company.role)");
    expect(context).toContain("adoptServerCompany(target, companyRevision)");
    expect(context).toContain("commitCompanySelection(company, { prefetch: true, serverSynced: true, revision })");
  });

  it("does not mount the hidden ERP command palette for ordinary POS users", () => {
    const shell = source("client/src/app/PosShell.tsx");

    expect(shell).toContain(
      "<CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} isPOS={true} user={user} />"
    );
  });
});
