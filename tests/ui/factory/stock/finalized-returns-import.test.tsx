/**
 * Finalized Sale Returns → Excel import: pick the customer, upload a real
 * .xlsx / .csv of bale references, review the server's matches grouped by
 * invoice, and post each invoice's return with the exact request.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import type ExcelJS from "exceljs";
import { respond, type RenderedPage } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { csvFile, workbookFile } from "./importFixtures";
import { RETURNS, matched, openReturns, preview } from "./returnsFixtures";

const writeFile = vi.hoisted(() => vi.fn<(workbook: ExcelJS.Workbook, name: string) => Promise<void>>());
vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile,
}));

const FILE_LABEL = "Excel (.xlsx) or CSV with Ref Code column";
const CUSTOMER_LABEL = "Choose customer before matching";

beforeEach(() => {
  writeFile.mockReset().mockResolvedValue(undefined);
});

async function uploadFor(page: RenderedPage, file: File, user = page.user) {
  const customer = await screen.findByRole("combobox", { name: CUSTOMER_LABEL });
  await waitFor(() => expect(customer).toBeEnabled());
  await choose(page, customer, "Acme Traders");
  await user.upload(screen.getByLabelText(FILE_LABEL), file);
}

async function previewTable() {
  return within(await screen.findByTestId("finalized-return-import-preview"));
}

describe("Finalized sale return import", () => {
  it("matches the uploaded references and returns them invoice by invoice", async () => {
    const rows = [matched("R-1", 101, 40), matched("R-2", 102, 40), matched("R-3", 103, 41, { productName: null })];
    const page = openReturns({
      api: (api) => {
        api.post(RETURNS + "/import-preview", preview(rows));
        api.post(RETURNS + "/apply", ({ body }) => {
          const { orderId, baleIds } = body as { orderId: number; baleIds: number[] };
          return {
            invoiceNumber: "x",
            quantity: baleIds.length,
            customerCredit: "1",
            revisedTotal: "0",
            warning: orderId === 41 ? "Snapshot stale" : null,
          };
        });
      },
    });
    const file = await workbookFile(
      [
        ["Article", "Ref Code"],
        ["LT-1", "R-1"],
        ["LT-1", " R-2 "],
        [null, null],
        ["LT-1", "R-3"],
      ],
      "returns.xlsx"
    );
    await uploadFor(page, file);

    await waitFor(() =>
      expect(page.sent("POST", RETURNS + "/import-preview")).toEqual([
        { references: ["R-1", "R-2", "R-3"], customerId: 5 },
      ])
    );
    const box = await previewTable();
    expect(await box.findByText("Acme Traders · returns.xlsx · 3 matched references · 0 issues")).toBeInTheDocument();
    expect(box.getByText("R-3").closest("tr")).toHaveTextContent("R-3matched1INV-41 — / LT-1Acme Traders");
    const invoice40 = defined(
      box.getByText("INV-40", { selector: "span" }).closest("label"),
      "... selector: 'span' }).closest('label')"
    );
    expect(invoice40).toHaveTextContent("INV-40MSKU 1 · Acme Traders2 bales");
    expect(box.getByText("INV-41", { selector: "span" }).closest("label")).toHaveTextContent(
      "No container · Acme Traders1 bales"
    );

    const apply = box.getByRole("button", { name: "Return all matched references (3 bales)" });
    const toggle = within(invoice40).getByRole("checkbox");
    await page.user.click(toggle);
    expect(apply).toHaveTextContent("1 bales");
    await page.user.click(toggle);
    expect(apply).toHaveTextContent("3 bales");
    await page.user.click(apply);
    // A second activation while review is pending must not queue another confirmation.
    fireEvent.click(apply);
    await page.user.click(await screen.findByTestId("button-confirm-cancel"));
    expect(screen.queryByTestId("button-confirm-confirm")).not.toBeInTheDocument();
    expect(page.sent("POST", RETURNS + "/apply")).toEqual([]);
    await page.user.click(apply);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));

    await waitFor(() => expect(page.sent("POST", RETURNS + "/apply")).toHaveLength(2));
    expect(page.sent("POST", RETURNS + "/apply")).toEqual([
      {
        orderId: 40,
        baleIds: [101, 102],
        expectedTotal: "9000.00",
        reason: "Selected finalized sale return import confirmed by the operator",
        confirmReturn: true,
      },
      {
        orderId: 41,
        baleIds: [103],
        expectedTotal: "1500.00",
        reason: "Selected finalized sale return import confirmed by the operator",
        confirmReturn: true,
      },
    ]);
    expect(await within(invoice40).findByText("2 Posted · Posted")).toBeInTheDocument();
    expect(box.getByText("1 Posted · Snapshot stale")).toBeInTheDocument();
    expect(await screen.findByText("3 bales · 0 failed invoices")).toBeInTheDocument();
  });

  it("returns only the invoices left ticked and reports one that fails", async () => {
    const rows = [matched("R-1", 101, 40), matched("R-3", 103, 41)];
    const page = openReturns({
      api: (api) => {
        api.post(RETURNS + "/import-preview", preview(rows));
        api.post(RETURNS + "/apply", respond(409, { message: "Invoice changed" }));
      },
    });
    await uploadFor(page, csvFile(["Ref Code,Note", "R-1,", "R-3,torn"], "refs.csv"));
    const box = await previewTable();
    await box.findByText("Acme Traders · refs.csv · 2 matched references · 0 issues");
    await page.user.click(
      within(
        defined(
          box.getByText("INV-41", { selector: "span" }).closest("label"),
          "... selector: 'span' }).closest('label')"
        )
      ).getByRole("checkbox")
    );
    await page.user.click(box.getByRole("button", { name: "Return all matched references (1 bales)" }));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));

    expect(await box.findByText("0 Posted · Invoice changed")).toBeInTheDocument();
    expect(page.sent("POST", RETURNS + "/apply")).toEqual([
      {
        orderId: 40,
        baleIds: [101],
        expectedTotal: "9000.00",
        reason: "Selected finalized sale return import confirmed by the operator",
        confirmReturn: true,
      },
    ]);
    expect(await screen.findByText("Some invoices failed")).toBeInTheDocument();
  });

  it("posts nothing while any reference has an issue", async () => {
    const rows = [
      matched("R-1", 101, 40),
      { reference: "R-9", status: "missing" as const, message: "Not on a finalized invoice" },
    ];
    const page = openReturns({ api: (api) => api.post(RETURNS + "/import-preview", preview(rows)) });
    await uploadFor(page, csvFile(["Barcode,Note", "R-1,", "R-9,"], "refs.csv"));
    const box = await previewTable();
    expect(await box.findByText(/1 matched references · 1 issues/)).toBeInTheDocument();
    expect(box.getByRole("alert")).toHaveTextContent("Nothing will be posted.");
    expect(box.getByText("R-9").closest("tr")).toHaveTextContent("R-9missing0— — / —Not on a finalized invoice");
    expect(box.getByRole("button", { name: /Return all matched references/ })).toBeDisabled();
    expect(page.sent("POST", RETURNS + "/apply")).toEqual([]);
  });

  it("refuses a sheet without a reference column before asking the server", async () => {
    const page = openReturns();
    await uploadFor(
      page,
      await workbookFile(
        [
          ["Article", "Qty"],
          ["LT-1", 2],
        ],
        "bad.xlsx"
      )
    );
    expect(
      await screen.findByText("No Ref Code / Reference / Barcode column found. Add a 'Ref Code' header.")
    ).toBeInTheDocument();
    expect(screen.getByText("Excel import failed")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    expect(screen.queryByTestId("finalized-return-import-preview")).not.toBeInTheDocument();
  });

  it("cannot read a one-column CSV, so nothing is sent", async () => {
    const page = openReturns();
    // Papa finds no delimiter to detect in a single column and the shared reader rejects the file.
    await uploadFor(page, csvFile(["Ref Code", "R-1"], "refs.csv"));
    expect(
      await screen.findByText("Could not parse CSV: Unable to auto-detect delimiting character; defaulted to ','", {
        selector: "div",
      })
    ).toBeInTheDocument();
    expect(screen.queryByTestId("finalized-return-import-preview")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("refuses a file that is not .xlsx or .csv", async () => {
    const page = openReturns();
    // The picker's accept list would hide a .txt; a drag-and-drop or "All files" pick still reaches the page.
    await uploadFor(
      page,
      new File(["R-1"], "refs.txt", { type: "text/plain" }),
      userEvent.setup({ applyAccept: false })
    );
    expect(await screen.findByText("Select a .xlsx or .csv file containing bale reference codes")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("keeps the file picker locked until a customer is chosen and shows a customer list failure", async () => {
    openReturns({ api: (api) => api.get(RETURNS + "/customers", respond(500, { message: "down" })) });
    expect(await screen.findByText("Could not load customer list")).toBeInTheDocument();
    expect(screen.getByLabelText(FILE_LABEL)).toBeDisabled();
  });

  it("exports the match report and the blank template", async () => {
    const page = openReturns({
      api: (api) => api.post(RETURNS + "/import-preview", preview([matched("R-1", 101, 40)])),
    });
    await page.user.click(await screen.findByRole("button", { name: "Download Excel template" }));
    await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
    const [template, templateName] = writeFile.mock.calls[0];
    expect(templateName).toBe("Finalized_Sale_Return_References.xlsx");
    expect(defined(template.getWorksheet("Returns"), "template.getWorksheet('Returns')").getCell("A1").value).toBe(
      "Ref Code"
    );

    await uploadFor(page, csvFile(["Ref Code,Note", "R-1,"], "refs.csv"));
    await page.user.click(await (await previewTable()).findByRole("button", { name: /Export matched Excel/ }));
    expect(await screen.findByText("Match report exported")).toBeInTheDocument();
    expect(writeFile).toHaveBeenCalledTimes(2);
    expect(writeFile.mock.calls[1][1]).toMatch(/\.xlsx$/);

    writeFile.mockRejectedValueOnce(new Error("Disk full"));
    await page.user.click((await previewTable()).getByRole("button", { name: /Export matched Excel/ }));
    expect(await screen.findByText("Could not export match report")).toBeInTheDocument();
  });

  it("clears the preview when the customer changes", async () => {
    const page = openReturns({
      api: (api) => api.post(RETURNS + "/import-preview", preview([matched("R-1", 101, 40)])),
    });
    await uploadFor(page, csvFile(["Ref Code,Note", "R-1,"], "refs.csv"));
    await (await previewTable()).findByText(/1 matched references/);
    await choose(page, screen.getByRole("combobox", { name: CUSTOMER_LABEL }), "Beta Imports");
    expect(screen.queryByTestId("finalized-return-import-preview")).not.toBeInTheDocument();
  });

  it("rejects a preview the server matched to another customer", async () => {
    const page = openReturns({
      api: (api) => api.post(RETURNS + "/import-preview", preview([matched("R-1", 101, 40)], 6)),
    });
    await uploadFor(page, csvFile(["Ref Code,Note", "R-1,"], "refs.csv"));
    expect(await screen.findByText("Select a customer before uploading bale references")).toBeInTheDocument();
    expect(screen.queryByTestId("finalized-return-import-preview")).not.toBeInTheDocument();
  });
});
