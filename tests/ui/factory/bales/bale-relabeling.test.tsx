/**
 * Bale Relabeling: a workbook of current reference codes is uploaded through
 * the real file input, validated, applied with the chosen print formats, then
 * printed and exported; bad files and refusals are reported; users without
 * the tab are redirected or told so.
 */
import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { vi } from "vitest";
import FactoryBaleRelabeling from "@/pages/factory/factorybalerelabeling/FactoryBaleRelabeling";
import { factoryFullAccess } from "../../pageMocks";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { choose, FACTORY_AXE } from "../invoices/factoryTestKit";
import { stubPrintWindows } from "./stockEntryFixtures";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const VALIDATE = "/api/factory/bales/relabel/validate";
const APPLY = "/api/factory/bales/relabel/apply";
const PREFLIGHT = "/api/factory/customer-orders/loading-list/automatic-print-preflight-batch";

async function workbook(header: string, refs: string[]): Promise<File> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Bales");
  sheet.addRow([header, "note"]);
  refs.forEach((ref) => sheet.addRow([ref, "x"]));
  const buffer = await book.xlsx.writeBuffer();
  return new File([buffer], "relabel.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function open(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<FactoryBaleRelabeling />, {
    appMode: "factory",
    route: "/factory/bale-relabeling",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get("/api/factory/bales/relabel/sessions", [
        {
          id: 4,
          createdAt: "2026-11-02T10:00:00Z",
          uploadedFilename: "old.xlsx",
          printFormat: "A4",
          totalRows: 3,
          validRows: 2,
          invalidRows: 1,
        },
      ]);
      fake.get("/api/factory/label-design-colors", []);
      api?.(fake);
    },
  });
}

type Page = ReturnType<typeof open>;

async function upload(page: Page, file: File) {
  await page.user.upload(await screen.findByLabelText("Excel File (.xlsx)"), file);
}

const results = [
  {
    currentRef: "REF-1",
    valid: true,
    productName: "LADY DRESS",
    articleCode: "HMD-101",
    weightKg: "45.25",
    status: "IN_STOCK",
  },
  { currentRef: "REF-2", valid: false, error: "Bale is sold" },
];
const applied = {
  sessionId: 9,
  items: [
    { oldRef: "REF-1", newRef: "REF-1001", productName: "LADY DRESS", articleCode: "HMD-101", weightKg: "45.25" },
  ],
};

describe("Bale relabeling", () => {
  it("validates the uploaded codes, applies the valid ones and prints every chosen format", async () => {
    const { windows } = stubPrintWindows();
    const page = open({
      api: (api) =>
        api
          .post(VALIDATE, { results })
          .post(APPLY, applied)
          .post(PREFLIGHT, { results: [{ baleId: 55, referenceNumber: "REF-1001", priorityAllocation: null }] }),
    });
    await upload(page, await workbook("Current Reference Code", ["REF-1", "REF-2", ""]));
    expect(await screen.findByText("2 reference code(s) found in file")).toBeInTheDocument();
    expect(screen.getByText("2 row(s) parsed")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-validate"));
    await waitFor(() =>
      expect(page.sent("POST", VALIDATE)).toEqual([{ rows: [{ currentRef: "REF-1" }, { currentRef: "REF-2" }] }])
    );
    const valid = await screen.findByTestId("row-validation-0");
    expect(within(valid).getByText("45.3")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-validation-1")).getByText("Bale is sold")).toBeInTheDocument();

    await page.user.click(within(screen.getByTestId("checkbox-format-STICKER")).getByRole("checkbox"));
    expect(screen.getByText("2 formats selected — each will open in a separate print window.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-apply"));
    await waitFor(() =>
      expect(page.sent("POST", APPLY)).toEqual([
        { rows: [{ currentRef: "REF-1" }], printFormat: "A4+STICKER", designColor: "purple", filename: "relabel.xlsx" },
      ])
    );
    expect(await screen.findByText("1 bales successfully relabeled.")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-result-0")).getByText("REF-1001")).toBeInTheDocument();
    expect(screen.getByText("#9")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-print-labels"));
    await waitFor(() => expect(windows).toHaveLength(2));
    expect(page.sent("POST", PREFLIGHT)).toEqual([{ items: [{ referenceNumber: "REF-1001" }] }]);
    await waitFor(() => expect(windows[1].document.write).toHaveBeenCalledWith(expect.stringContaining("REF-1001")));

    await page.user.click(screen.getByTestId("button-export-csv"));
    const [blob, name] = downloads.downloadBlob.mock.calls[0];
    expect(name).toMatch(/^relabeling-9.*\.csv$/);
    // The file starts with a UTF-8 byte-order mark so Excel reads it as UTF-8.
    expect([...new Uint8Array(await (blob as Blob).arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await (blob as Blob).text()).toBe(
      "old_reference_code,new_reference_code,product_name,article_code,weight_kg,status\n" +
        'REF-1,REF-1001,"LADY DRESS",HMD-101,45.25,SUCCESS'
    );
    await page.user.click(screen.getByTestId("button-toggle-preview"));
    expect(screen.getByTestId("button-toggle-preview")).toHaveTextContent("Show");
    await page.user.click(screen.getByTestId("button-start-over"));
    expect(await screen.findByText("Click to select a file")).toBeInTheDocument();
  });

  it("stops printing when the priority preparation fails", async () => {
    const { windows } = stubPrintWindows();
    const page = open({
      api: (api) =>
        api
          .post(VALIDATE, { results })
          .post(APPLY, applied)
          .post(PREFLIGHT, respond(409, { message: "Loading changed" })),
    });
    await upload(page, await workbook("ref", ["REF-1"]));
    await page.user.click(await screen.findByTestId("button-validate"));
    await page.user.click(await screen.findByTestId("button-apply"));
    await page.user.click(await screen.findByTestId("button-print-labels"));
    expect(await screen.findByText("Priority printing failed")).toBeInTheDocument();
    expect(windows).toHaveLength(0);
  });

  it("rejects a workbook without a reference column and sends nothing", async () => {
    const page = open();
    await upload(page, await workbook("Description", ["REF-1"]));
    expect(await screen.findByText(/Could not find a reference code column/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-validate")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused validation and an apply with nothing valid", async () => {
    const page = open({ api: (api) => api.post(VALIDATE, respond(400, { message: "Too many rows" })) });
    await upload(page, await workbook("barcode", ["REF-2"]));
    await page.user.click(await screen.findByTestId("button-validate"));
    expect(await screen.findByText("Validation failed")).toBeInTheDocument();

    page.api.post(VALIDATE, { results: [results[1]] });
    await page.user.click(screen.getByTestId("button-validate"));
    expect(await screen.findByText("No valid rows found. Please fix your file and start over.")).toBeInTheDocument();
    expect(screen.getByTestId("button-apply")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-cancel"));
    expect(await screen.findByText("Click to select a file")).toBeInTheDocument();
    expect(page.sent("POST", APPLY)).toEqual([]);
  });

  it("reports a refused apply and keeps the A4 design choice", async () => {
    const page = open({
      api: (api) =>
        api
          .get("/api/factory/label-design-colors", [
            {
              id: 1,
              slug: "purple",
              label: "Purple",
              colorHex: "#6d28d9",
              isDefault: true,
              hasCustom: false,
              lastModified: null,
            },
            {
              id: 2,
              slug: "green",
              label: "Green",
              colorHex: "#15803d",
              isDefault: false,
              hasCustom: false,
              lastModified: null,
            },
          ])
          .post(VALIDATE, { results })
          .post(APPLY, respond(409, { message: "Reference already used" })),
    });
    await upload(page, await workbook("ref", ["REF-1"]));
    await page.user.click(await screen.findByTestId("button-validate"));
    await choose(page, await screen.findByRole("combobox", { name: "A4 Label Design" }), "Green");
    await page.user.click(screen.getByTestId("button-apply"));
    expect(await screen.findByText("Apply failed")).toBeInTheDocument();
    expect(page.sent("POST", APPLY)).toEqual([expect.objectContaining({ printFormat: "A4", designColor: "green" })]);
  });

  it("lists recent sessions", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-toggle-history"));
    const row = await screen.findByTestId("row-session-4");
    expect(within(row).getByText("old.xlsx")).toBeInTheDocument();
    expect(within(row).getByText("A4")).toBeInTheDocument();
  });

  it("downloads the reference template", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-download-template"));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloads.downloadBlob.mock.calls[0][1]).toBe("bale-relabeling-template.xlsx");
  });

  it("sends a user with only wipers re-entry to that tab, and tells others nothing is available", async () => {
    const base = { ...factoryFullAccess(), companyId: 1, companyName: "Test Co" };
    const page = open({ factoryAccess: { ...base, hiddenCostFields: ["hide_tab_relabeling_main"] } });
    await waitFor(() => expect(page.path()).toBe("/factory/bale-relabeling/wipers-re-entry"));
    page.unmount();
    open({
      factoryAccess: { ...base, hiddenCostFields: ["hide_tab_relabeling_main", "hide_tab_relabeling_wipers"] },
    });
    expect(await screen.findByText("No Bale Relabeling tabs are available for this user.")).toBeInTheDocument();
  });
});
