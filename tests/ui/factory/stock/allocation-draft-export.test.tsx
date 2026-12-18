/**
 * Stock Allocation V5: edit the expected quantities of a proforma's untouched
 * draft containers, export the filtered allocation to Excel, follow a focused
 * proforma link, and the phone card layout of the same rows.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import type ExcelJS from "exceljs";
import { respond } from "../../pageHarness";
import { emulateViewport } from "../../viewport";
import { ALLOCATION_URL, ROWS, TOTALS, expand, openAllocation, snapshot, tableRow } from "./allocationFixtures";

const writeFile = vi.hoisted(() => vi.fn<(workbook: ExcelJS.Workbook, name: string) => Promise<void>>());
vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile,
}));

const DRAFT_URL = "/api/factory/v5/proforma/100/draft-expected-lines";

beforeEach(() => {
  writeFile.mockReset().mockResolvedValue(undefined);
});

describe("Stock allocation draft quantities", () => {
  it("saves new expected quantities for every article in the untouched draft containers", async () => {
    const page = openAllocation({ api: (api) => api.patch(DRAFT_URL, { updated: 2 }) });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-edit-draft-100"));
    const dialog = within(await screen.findByRole("dialog"));
    // The complete catalogue is loaded, page by page.
    const full = defined(page.api.callsTo("GET", ALLOCATION_URL).at(-1), "...callsTo('GET', ALLOCATION_URL).at(-1)");
    expect(full.query.get("pagination")).toBe("1");
    expect(full.query.get("page")).toBe("1");

    expect(dialog.getByText("Beta Bales").closest("div.grid")).toHaveTextContent("Beta BalesB251×");
    expect(dialog.getByText("Alpha Bales").closest("div.grid")).toHaveTextContent("Alpha BalesA161×");
    await page.user.clear(dialog.getByTestId("input-v5-edit-draft-qty-A1"));
    await page.user.type(dialog.getByTestId("input-v5-edit-draft-qty-A1"), "9");
    await page.user.click(dialog.getByTestId("button-v5-edit-draft-submit"));

    await waitFor(() =>
      expect(page.sent("PATCH", DRAFT_URL)).toEqual([
        {
          updates: [
            { articleCode: "B2", expectedQty: 5 },
            { articleCode: "A1", expectedQty: 9 },
          ],
        },
      ])
    );
    expect(await screen.findByText("Draft quantities updated (2 lines changed).")).toBeInTheDocument();
  });

  it("reports a refused update and a catalogue that cannot load", async () => {
    let catalogueFails = false;
    const page = openAllocation({
      api: (api) => {
        api.get(ALLOCATION_URL, ({ query }) =>
          catalogueFails && query.get("pagination") ? respond(500, { message: "Catalogue offline" }) : snapshot()
        );
        api.patch(DRAFT_URL, respond(422, { message: "Already loading" }));
      },
    });
    const table = await expand(page, "A1");
    await page.user.click(table.getByTestId("button-v5-edit-draft-100"));
    await page.user.click(await screen.findByTestId("button-v5-edit-draft-submit"));
    expect(await screen.findByText("Error updating quantities")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-v5-edit-draft-cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    catalogueFails = true;
    await page.user.click(table.getByTestId("button-v5-edit-draft-100"));
    expect(await screen.findByText("Catalogue offline")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Stock allocation export", () => {
  it("exports the table's rows narrowed by the chosen balance signs, with totals", async () => {
    const page = openAllocation();
    await tableRow("A1");
    await page.user.click(screen.getByTestId("button-v5-export-excel"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByTestId("checkbox-export-positive")).toHaveTextContent("1 rows");
    expect(dialog.getByTestId("checkbox-export-negative")).toHaveTextContent("1 rows");
    expect(dialog.getByTestId("checkbox-export-zero")).toHaveTextContent("1 rows");
    expect(dialog.getByText(/rows will be exported/).textContent).toBe("2 rows will be exported");

    await page.user.click(within(dialog.getByTestId("checkbox-export-zero")).getByRole("checkbox"));
    await page.user.click(within(dialog.getByTestId("checkbox-export-negative")).getByRole("checkbox"));
    await page.user.click(dialog.getByTestId("button-export-confirm"));

    await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
    const [workbook, name] = writeFile.mock.calls[0];
    expect(name).toMatch(/^stock_allocation_\d{8}\.xlsx$/);
    const sheet = defined(workbook.getWorksheet("Stock Allocation"), "...book.getWorksheet('Stock Allocation')");
    const values = (row: number) => (sheet.getRow(row).values as unknown[]).slice(1, 7);
    expect(values(6)).toEqual(["A1", "Alpha Bales", 20, 12, 5, 8]);
    expect(values(7)).toEqual(["Z4", "Zero Item", 0, 0, 0, 0]);
    expect(values(8)).toEqual(["TOTALS", "2 products", 20, 12, 5, 8]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("cannot export with no balance sign selected and reports a failed download", async () => {
    writeFile.mockImplementation(() => {
      throw new Error("Disk full");
    });
    const page = openAllocation();
    await tableRow("A1");
    await page.user.click(screen.getByTestId("button-v5-export-excel"));
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.click(within(dialog.getByTestId("checkbox-export-positive")).getByRole("checkbox"));
    await page.user.click(within(dialog.getByTestId("checkbox-export-negative")).getByRole("checkbox"));
    expect(dialog.getByText("Select at least one filter above")).toBeInTheDocument();
    expect(dialog.getByTestId("button-export-confirm")).toBeDisabled();

    await page.user.click(within(dialog.getByTestId("checkbox-export-negative")).getByRole("checkbox"));
    await page.user.click(dialog.getByTestId("button-export-confirm"));
    expect(await screen.findByText("Disk full")).toBeInTheDocument();
    await page.user.click(dialog.getByTestId("button-export-cancel"));
  });

  it("reports an export whose complete data cannot load", async () => {
    const page = openAllocation({
      api: (api) =>
        api.get(ALLOCATION_URL, ({ query }) =>
          query.get("pagination") ? respond(500, { message: "Export source offline" }) : snapshot()
        ),
    });
    await tableRow("A1");
    await page.user.click(screen.getByTestId("button-v5-export-excel"));
    await page.user.click(await screen.findByTestId("button-export-confirm"));
    expect(await screen.findByText("Export source offline")).toBeInTheDocument();
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("Stock allocation focus and phone layout", () => {
  it("expands the rows of a focused proforma from the link", async () => {
    openAllocation({ route: "/factory/stock-allocation-v5?proformaId=100" });
    const row = await tableRow("A1");
    expect(
      await within(defined(row.closest("table"), "row.closest('table')")).findByTestId("detail-v5-container-502")
    ).toBeInTheDocument();
  });

  it("turns an old edit link into the full-page proforma editor", async () => {
    const page = openAllocation({ route: "/factory/stock-allocation-v5?proformaId=100&openEdit=true" });
    await waitFor(() => expect(page.path()).toBe("/factory/stock-allocation-v5/proformas/100/edit"));
  });

  it("shows the phone cards with the same quantities and actions", async () => {
    emulateViewport(390);
    const page = openAllocation({ api: (api) => api.post("/api/factory/v5/proforma/100/add-containers", {}) });
    const mobile = within(await screen.findByTestId("v5-mobile-list"));
    expect(mobile.getByTestId("v5-mobile-totals")).toHaveTextContent("Stock1233Expected17Loaded5Balance+1216");
    expect(mobile.getByTestId("text-v5-mobile-balance-B2")).toHaveTextContent("-2");
    expect(mobile.getByTestId("card-v5-mobile-A1")).toHaveTextContent("Stock Available20Expected to Load12");

    await page.user.click(mobile.getByTestId("button-v5-mobile-expand-A1"));
    const proforma = within(mobile.getByTestId("detail-v5-mobile-proforma-100"));
    expect(proforma.getByText("2 open · 12 planned · 10 remaining")).toBeInTheDocument();
    expect(proforma.getByTestId("detail-v5-mobile-container-502")).toHaveTextContent("CT-2Loading2/6-4");

    await page.user.click(proforma.getByTestId("button-v5-mobile-cancel-container-501"));
    await page.user.click(await screen.findByTestId("button-v5-cancel-ct-dismiss"));
    await page.user.click(proforma.getByTestId("button-v5-mobile-link-container-100"));
    await page.user.click(await screen.findByTestId("button-v5-link-cancel"));
    await page.user.click(proforma.getByTestId("button-v5-mobile-add-containers-100"));
    await page.user.click(await screen.findByTestId("button-v5-ct-submit"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/v5/proforma/100/add-containers")).toEqual([
        { containerNames: ["Container 4"] },
      ])
    );
    await page.user.click(proforma.getByTestId("button-v5-mobile-edit-draft-100"));
    expect(await screen.findByText("Edit Draft Quantities")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-v5-edit-draft-cancel"));
    await page.user.click(proforma.getByTestId("button-v5-mobile-edit-proforma-100"));
    expect(page.path()).toBe("/factory/stock-allocation-v5/proformas/100/edit");
  });

  it("marks a shortfall in the phone totals", async () => {
    emulateViewport(390);
    const shortfall = { ...TOTALS, freeToPromise: -7 };
    openAllocation({ api: (api) => api.get(ALLOCATION_URL, snapshot(ROWS, shortfall)) });
    const totals = within(await screen.findByTestId("v5-mobile-totals"));
    expect(totals.getByText("-7")).toHaveClass("text-destructive");
  });

  it("leaves the phone totals out when the response has none", async () => {
    emulateViewport(390);
    openAllocation({ api: (api) => api.get(ALLOCATION_URL, { ...snapshot(ROWS), totals: null }) });
    await screen.findByTestId("card-v5-mobile-A1");
    expect(screen.queryByTestId("v5-mobile-totals")).not.toBeInTheDocument();
  });

  it("hides phone actions from View Only users", async () => {
    emulateViewport(390);
    const page = openAllocation({ role: "View Only", rows: ROWS.slice(1, 2) });
    const mobile = within(await screen.findByTestId("v5-mobile-list"));
    await page.user.click(mobile.getByTestId("button-v5-mobile-expand-A1"));
    expect(mobile.getByTestId("detail-v5-mobile-container-501")).toBeInTheDocument();
    expect(mobile.queryByTestId("button-v5-mobile-add-containers-100")).not.toBeInTheDocument();
    expect(mobile.queryByTestId("button-v5-mobile-cancel-container-501")).not.toBeInTheDocument();
  });
});
