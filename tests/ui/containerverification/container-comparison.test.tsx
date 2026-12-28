/** Comparing what was loaded with what the proforma asked for. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { captureDownloads, workbookBytes } from "../downloads";
import { choose } from "../pageControls";
import { respond } from "../pageHarness";
import { openVerification, result, SUMMARY } from "./verification";

const comparison = () => screen.getByRole("button", { name: "Generate Comparison" });
const proforma = () => screen.getByRole("combobox", { name: "Proforma" });

async function compareWith(page: Awaited<ReturnType<typeof openVerification>>, reference: string) {
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Supplier" })).toHaveTextContent("Textile Ltd"));
  await choose(page, proforma(), reference);
  await waitFor(() => expect(comparison()).toBeEnabled());
  await page.user.click(comparison());
}

describe("comparing a container with its proforma", () => {
  it("splits the differences into four lists with totals, and a short summary", async () => {
    const page = await openVerification();
    await compareWith(page, "PF-20");
    expect(await screen.findByText("Overloaded (1)")).toBeInTheDocument();
    expect(page.api.callsTo("GET", SUMMARY)[0].query.get("proformaId")).toBe("20");
    const totals = screen.getAllByRole("row", { name: /^Total/ }).map((row) => row.textContent);
    expect(totals).toEqual([
      // The loaded-items list closes with its own quantity total.
      "Total10",
      "Total (1 items)1013+3",
      "Total (2 items)206-14",
      "Total (1 items)290.000200.00",
      "Total (2 items)+50.00",
    ]);
    expect(screen.getByRole("row", { name: /^Hats/ })).toHaveTextContent("100.0095.00-5.00-50.00");
    expect(screen.queryByTestId("alert-alias-conflicts")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Show Summary" }));
    const tiles = screen.getAllByText(/^Total \(\d\)$/).map((label) => label.parentElement?.textContent);
    expect(tiles).toEqual(["Total (1)+3", "Total (2)-14", "Total (1)2", "Total (2)+50.00"]);
    await page.user.click(screen.getByRole("button", { name: "Hide Summary" }));
    expect(screen.getByRole("button", { name: "Show Summary" })).toBeInTheDocument();
  });

  it("puts a comparison away when another proforma is chosen", async () => {
    const page = await openVerification();
    await compareWith(page, "PF-20");
    await screen.findByText("Overloaded (1)");
    await choose(page, proforma(), "PF-21");
    expect(screen.queryByText("Overloaded (1)")).toBeNull();
    expect(screen.queryByTestId("button-export-excel")).toBeNull();
    await choose(page, screen.getByRole("combobox", { name: "Supplier" }), "SUP6");
    expect(proforma()).toHaveTextContent("Select proforma");
    expect(comparison()).toBeDisabled();
  });

  it("warns a developer about barcodes that belong to two items", async () => {
    const page = await openVerification(undefined, "", "Developer");
    await compareWith(page, "PF-20");
    expect(await screen.findByText(/^1 barcode alias conflict detected/)).toBeInTheDocument();
    expect(screen.getByText(/is aliased to Shirts \(A1\).*Belts \(X9\)/)).toBeInTheDocument();
  });

  it("says when everything matches and when the comparison is refused", async () => {
    const page = await openVerification((api) => api.get(SUMMARY, respond(404, { message: "Proforma not found" })));
    await compareWith(page, "PF-20");
    expect(await screen.findByText("Proforma not found")).toBeInTheDocument();
    page.api.get(SUMMARY, { ...result, comparison: [], aliasConflicts: [] });
    // The list on screen could not be read again; the comparison does not depend on it.
    page.api.post("/api/containers/5/auto-populate-loaded-items", respond(400, { message: "No purchase orders" }));
    await page.user.click(comparison());
    expect(await screen.findByText("Overloaded (0)")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Show Summary" }));
    expect(screen.getAllByText("None")).toHaveLength(8);
  });

  it("compares by itself when opened to compare, with the starred proforma of the destination", async () => {
    const page = await openVerification(undefined, "?autoCompare=true&supplierId=4");
    expect(await screen.findByText("Overloaded (1)")).toBeInTheDocument();
    expect(page.api.callsTo("GET", SUMMARY).map(({ query }) => query.get("proformaId"))).toEqual(["21"]);
    page.unmount();
    const other = await openVerification(undefined, "?autoCompare=true&supplierId=4&destinationCompanyId=8");
    expect(await screen.findByText("Overloaded (1)")).toBeInTheDocument();
    expect(other.api.callsTo("GET", SUMMARY).map(({ query }) => query.get("proformaId"))).toEqual(["22"]);
  });

  it("names a supplier that is not in this company's list", async () => {
    await openVerification((api) => {
      api.get("/api/suppliers", []);
      api.get("/api/suppliers/4", { supplier: { id: 4, legalName: "Parent Textile" } });
    });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Supplier" })).toHaveTextContent("Parent Textile"));
  });

  it("downloads both workbooks, opens the proforma, and needs a connection to export", async () => {
    const downloads = captureDownloads();
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = await openVerification((api) => {
      api.get("/api/suppliers/4/containers/5/verification-export.xlsx", workbookBytes());
      api.get("/api/suppliers/4/containers/5/verification-summary-export.xlsx", respond(500, { message: "Too big" }));
    });
    await compareWith(page, "PF-20");
    await page.user.click(await screen.findByTestId("button-export-excel"));
    await waitFor(() =>
      expect(downloads.names()).toEqual([expect.stringMatching(/container.verification.5.*\.xlsx$/i)])
    );
    await page.user.click(screen.getByTestId("button-export-summary-excel"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "View Proforma" }));
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/\/suppliers\/4\/proformas\?proformaId=20$/),
      "_blank",
      "noopener,noreferrer"
    );
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await page.user.click(screen.getByTestId("button-export-excel"));
    await page.user.click(screen.getByTestId("button-export-summary-excel"));
    expect((await screen.findAllByText("Exports require a connection")).length).toBeGreaterThan(0);
    expect(downloads.files).toHaveLength(1);
    online.mockRestore();
    open.mockRestore();
    downloads.restore();
  });

  it("goes back to the container", async () => {
    const page = await openVerification();
    expect(await screen.findByText(/^MSKU5/)).toBeInTheDocument();
    await page.user.click(within(screen.getByTestId("page-header")).getByRole("button", { name: /back/i }));
    expect(page.path()).toBe("/containers/5");
  });
});
