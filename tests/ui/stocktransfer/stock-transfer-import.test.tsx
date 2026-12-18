/**
 * Importing a multi-source transfer from Excel: the file is parsed by the
 * server, the preview is validated against a chosen destination, and Import
 * sends only the rows that passed, after a confirmation when some failed.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { BRANCH, OIL, RICE, WAREHOUSE, openTransferForm } from "./stockTransferPage";
import type { RenderedPage } from "../pageHarness";

const PARSE = "/api/stock-transfer-import/parse-multi-source";
const VALIDATE = "/api/stock-transfer-import/validate-multi-source";
const IMPORT = "/api/stock-transfer-import/import-multi-source";

const PREVIEW = {
  fileName: "transfer.xlsx",
  totalItems: 2,
  items: [
    { rowNum: 2, barcode: "RICE", quantity: 4, sourceLocation: WAREHOUSE.name },
    { rowNum: 3, barcode: "NOPE", quantity: 1, sourceLocation: WAREHOUSE.name },
  ],
};
const RICE_OK = {
  rowNum: 2,
  barcode: "RICE",
  quantity: "4",
  stockItemId: RICE.id,
  stockItemName: RICE.name,
  sourceLocationId: WAREHOUSE.id,
  currentStock: 40,
  averageRate: "12.50",
};
const NOPE_BAD = { rowNum: 3, barcode: "NOPE", quantity: "1", error: "Barcode not found" };
const CLEAN = {
  errors: [],
  warnings: [],
  validatedItems: [
    RICE_OK,
    { ...RICE_OK, barcode: "OIL", stockItemId: OIL.id, stockItemName: OIL.name, currentStock: 6 },
  ],
};
const WITH_ERROR = { errors: ["Row 3: Barcode not found"], warnings: [], validatedItems: [RICE_OK, NOPE_BAD] };

function spreadsheet(): File {
  return new File(["Source Location,Barcode,Quantity\nWarehouse,RICE,4\n"], "transfer.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function openImport(api: (api: FakeApi) => void = () => undefined) {
  return openTransferForm({}, { api });
}

async function parseFile(page: RenderedPage): Promise<HTMLElement> {
  await page.user.click(await screen.findByRole("button", { name: "Import" }));
  const dialog = await screen.findByRole("dialog", { name: /Import Stock Transfer from Excel/ });
  expect(within(dialog).getByRole("button", { name: "Parse File" })).toBeDisabled();
  await page.user.upload(within(dialog).getByLabelText("Excel File"), spreadsheet());
  expect(within(dialog).getByText("Selected: transfer.xlsx")).toBeInTheDocument();
  await page.user.click(within(dialog).getByRole("button", { name: "Parse File" }));
  await within(dialog).findByText("Preview (2 items)");
  return dialog;
}

async function validateTo(page: RenderedPage, dialog: HTMLElement, destination: string): Promise<void> {
  await page.user.click(within(dialog).getByRole("combobox", { name: "Destination Location" }));
  await page.user.click(await screen.findByRole("option", { name: destination }));
  await page.user.click(within(dialog).getByRole("button", { name: "Validate" }));
}

describe("Stock transfer Excel import", () => {
  it("uploads the chosen file for parsing and previews its rows as not validated", async () => {
    const page = openImport((api) => api.post(PARSE, PREVIEW));
    const dialog = await parseFile(page);
    const body = page.sent("POST", PARSE)[0] as FormData;
    expect((body.get("file") as File).name).toBe("transfer.xlsx");
    expect(await screen.findByText("Found 2 item(s). Click Validate to check the data.")).toBeInTheDocument();
    const row = within(dialog).getByTestId("import-preview-row-0");
    expect(row).toHaveTextContent(`${WAREHOUSE.name}RICEUnknown4-Not validated`);
    expect(within(dialog).getByRole("button", { name: "Import Transfer" })).toBeDisabled();
  });

  it("shows the server's parse error", async () => {
    const page = openImport((api) => api.post(PARSE, respond(400, { message: "Missing Barcode column" })));
    await page.user.click(await screen.findByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog");
    await page.user.upload(within(dialog).getByLabelText("Excel File"), spreadsheet());
    await page.user.click(within(dialog).getByRole("button", { name: "Parse File" }));
    expect(await screen.findByText("Parse error")).toBeInTheDocument();
    expect(screen.getByText("Missing Barcode column")).toBeInTheDocument();
  });

  it("validates against the destination and imports every row when all pass", async () => {
    const page = openImport((api) => {
      api.post(PARSE, PREVIEW);
      api.post(VALIDATE, CLEAN);
      api.post(IMPORT, { itemsCount: 2 });
    });
    const dialog = await parseFile(page);
    await page.user.type(within(dialog).getByLabelText("Notes (Optional)"), "From sheet");
    await validateTo(page, dialog, BRANCH.name);

    await waitFor(() => expect(page.sent("POST", VALIDATE)).toHaveLength(1));
    expect(page.sent("POST", VALIDATE)[0]).toEqual({ destinationLocationId: BRANCH.id, items: PREVIEW.items });
    expect(await screen.findByText("Validation passed")).toBeInTheDocument();
    expect(within(dialog).getByTestId("import-preview-row-0")).toHaveTextContent(`${RICE.name}440OK`);

    await page.user.click(within(dialog).getByRole("button", { name: "Import Transfer" }));
    await waitFor(() => expect(page.sent("POST", IMPORT)).toHaveLength(1));
    expect(page.sent("POST", IMPORT)[0]).toEqual({
      destinationLocationId: BRANCH.id,
      transferDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      notes: "From sheet",
      items: CLEAN.validatedItems,
    });
    expect(await screen.findByText("2 items transferred successfully.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("lists validation errors and imports only the valid rows after confirmation", async () => {
    const page = openImport((api) => {
      api.post(PARSE, PREVIEW);
      api.post(VALIDATE, WITH_ERROR);
      api.post(IMPORT, { itemsCount: 1 });
    });
    const dialog = await parseFile(page);
    await validateTo(page, dialog, BRANCH.name);
    expect(await screen.findByText("Found 1 issue(s). Please review before importing.")).toBeInTheDocument();
    expect(within(dialog).getByText("Row 3: Barcode not found")).toBeInTheDocument();
    expect(within(dialog).getByTestId("import-preview-row-1")).toHaveTextContent("Barcode not found");

    await page.user.click(within(dialog).getByRole("button", { name: "Import Transfer (1 valid)" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Import with Validation Errors?" });
    expect(confirm).toHaveTextContent("1 of 2 items have validation errors and will be skipped.");
    expect(page.sent("POST", IMPORT)).toEqual([]);
    await page.user.click(within(confirm).getByRole("button", { name: "Import 1 Item(s)" }));
    await waitFor(() => expect(page.sent("POST", IMPORT)).toHaveLength(1));
    expect(page.sent("POST", IMPORT)[0]).toMatchObject({ destinationLocationId: BRANCH.id, items: [RICE_OK] });
  });

  it("imports nothing when every row failed", async () => {
    const page = openImport((api) => {
      api.post(PARSE, PREVIEW);
      api.post(VALIDATE, { errors: ["bad", "worse"], warnings: [], validatedItems: [NOPE_BAD, NOPE_BAD] });
    });
    const dialog = await parseFile(page);
    await validateTo(page, dialog, BRANCH.name);
    await page.user.click(await within(dialog).findByRole("button", { name: "Import Transfer (0 valid)" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("All 2 items have validation errors. Nothing will be imported.");
    await page.user.click(within(confirm).getByRole("button", { name: "OK" }));
    expect(await screen.findByText("All items had validation errors. No transfer was created.")).toBeInTheDocument();
    expect(page.sent("POST", IMPORT)).toEqual([]);
  });

  it("explains a template download the server could not provide", async () => {
    const page = openImport((api) =>
      api.get("/api/stock-transfer-import/template-multi-source", respond(500, { message: "Template unavailable" }))
    );
    await page.user.click(await screen.findByRole("button", { name: "Import" }));
    await page.user.click(await screen.findByRole("button", { name: "Template" }));
    expect(await screen.findByText("Template download failed")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
