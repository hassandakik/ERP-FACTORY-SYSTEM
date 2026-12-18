import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderPage, respond } from "./pageHarness";
import { CentralizedSupplierHistoryPanel } from "@/pages/suppliers/CentralizedSupplierHistoryPanel";
import { HistoricalOtwPreviewPanel } from "@/pages/poimport/HistoricalOtwPreviewPanel";

const archivePath = "/api/intercompany-container-trading/supplier-history";
const previewPath = "/api/intercompany-container-trading/historical-otw-preview";
const company = { id: 10, companyType: "properties" as const };
const props = {
  companyId: 10,
  erpCompanyId: 11,
  asOf: "2026-12-18",
  baselineDigest: "a".repeat(64),
  supplierPlanDigest: "b".repeat(64),
  reason: "Historical review",
  mappings: [],
  candidates: [
    { containerId: 42, companyId: 11, containerNumber: "ABCU1234567", scope: "otw-review", cost: "100.00" },
    { containerId: 43, companyId: 11, containerNumber: "CLOSED", scope: "closed", cost: "50.00" },
  ],
};

describe("historical report presentation keeps its safety boundaries", () => {
  it("does not expose or fetch historical supplier balances when hidden", () => {
    const page = renderPage(<CentralizedSupplierHistoryPanel supplierId={5} hideBalances />, {
      company,
      role: "Developer",
      appMode: "properties",
    });
    expect(screen.queryByTestId("centralized-supplier-history")).toBeNull();
    expect(page.api.callsTo("GET", archivePath)).toHaveLength(0);
  });

  it("preserves the developer-only archive gate", () => {
    const page = renderPage(<CentralizedSupplierHistoryPanel supplierId={5} />, {
      company,
      role: "Manager",
      appMode: "properties",
    });
    expect(screen.queryByTestId("centralized-supplier-history")).toBeNull();
    expect(page.api.callsTo("GET", archivePath)).toHaveLength(0);
  });

  it("loads the archive only after expansion and retries a failed read", async () => {
    const page = renderPage(<CentralizedSupplierHistoryPanel supplierId={5} />, {
      company,
      role: "Developer",
      appMode: "properties",
      api: (api) => api.get(archivePath, respond(503, { message: "unavailable" })),
    });
    const open = screen.getByRole("button", { name: "Original supplier history" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    expect(page.api.callsTo("GET", archivePath)).toHaveLength(0);
    await page.user.click(open);
    expect(open).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Historical archive unavailable")).toBeInTheDocument();
    page.api.get(archivePath, {
      propertiesCompanyId: 10,
      targetSupplierId: 5,
      displayOnly: true,
      countsInCurrentLedger: false,
      histories: [],
    });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No committed supplier centralization history.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("requires original cost evidence and only submits the non-posting OTW preview", async () => {
    const page = renderPage(<HistoricalOtwPreviewPanel {...props} />, {
      company,
      role: "Developer",
      appMode: "properties",
      api: (api) =>
        api.post(previewPath, {
          digest: "c".repeat(64),
          data: {
            propertiesCompanyId: 10,
            erpCompanyId: 11,
            baselineDigest: props.baselineDigest,
            supplierPlanDigest: props.supplierPlanDigest,
            postingAuthorized: false,
            readyContainerIds: [],
            rows: [],
            groupHeldReasons: [],
            heldSupplierIds: [],
            landedTotal: "100.00",
          },
        }),
    });
    const run = screen.getByRole("button", { name: "Preview OTW resale" });
    expect(run).toBeDisabled();
    expect(screen.queryByLabelText("Select CLOSED")).toBeNull();
    await page.user.click(screen.getByRole("checkbox", { name: "Select ABCU1234567" }));
    expect(run).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Cost evidence for ABCU1234567"), {
      target: { value: "Reviewed original invoice" },
    });
    expect(run).toBeEnabled();
    await page.user.click(run);
    await waitFor(() => expect(page.api.callsTo("POST", previewPath)).toHaveLength(1));
    expect(await screen.findByText("Total landed cost USD")).toBeInTheDocument();
    expect(page.writes().map(({ path }) => path)).toEqual([previewPath]);
  });
});
