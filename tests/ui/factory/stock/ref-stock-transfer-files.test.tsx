/** REF stock transfer: workbooks in and out, the lost-bale list, and the voucher page that hosts the screen. */
import { screen, waitFor } from "@testing-library/react";
import { utils, writeFile } from "@/lib/excelHelper";
import FactoryRefStockTransfer from "@/pages/factory/ref-stock-transfer/FactoryRefStockTransfer";
import FactoryVouchers from "@/pages/factory/ref-stock-transfer/FactoryVouchers";
import { renderPage, respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { captureDownloads, workbookRows } from "../downloads";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const BASE = "/api/factory/ref-stock-transfers";
const OPTIONS = {
  locations: [
    { id: 1, name: "Main" },
    { id: 2, name: "Yard" },
  ],
  businessDate: "2026-12-06",
};
const lost = (id: number, locationName: string | null) => ({
  baleId: id,
  reference: `REF${id}`,
  articleCode: "A1",
  productName: "Shirts",
  weightKg: "45",
  locationName,
  status: "lost",
});

function open(api: (fake: FakeApi) => void = () => undefined) {
  return renderPage(<FactoryRefStockTransfer companyId={1} options={OPTIONS} />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get(BASE, []).get(`${BASE}/lost`, { rows: [], nextAfterId: null });
      api(fake);
    },
  });
}

describe("REF stock transfer files", () => {
  it("saves an empty template", async () => {
    const files = captureDownloads();
    const page = open();
    await page.user.click(screen.getByRole("button", { name: /template/i }));
    await waitFor(() => expect(files).toHaveLength(1));
    expect(files[0].name).toBe("REF-stock-transfer-template.xlsx");
    expect((await workbookRows(files[0]))[0]).toEqual([
      "REF CODE",
      "Article",
      "Product",
      "Weight (kg)",
      "Validation",
      "Last known location",
      "Status",
    ]);
  });

  it("reads the codes from the first column of a workbook", async () => {
    const files = captureDownloads();
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.aoa_to_sheet([["REF CODE"], ["REF7"], ["REF8"]]), "Codes");
    await writeFile(book, "codes.xlsx");
    const page = open();
    await page.user.upload(
      screen.getByLabelText("Import Excel REF codes"),
      new File([files[0].blob], "codes.xlsx", { type: files[0].blob.type })
    );
    await waitFor(() => expect(screen.getByLabelText(/Paste REF codes/)).toHaveValue("REF7\nREF8"));
  });

  it("refuses a spreadsheet over 10 MB", async () => {
    const page = open();
    const file = new File(["x"], "big.csv", { type: "text/csv" });
    Object.defineProperty(file, "size", { value: 11 * 1024 * 1024 });
    await page.user.upload(screen.getByLabelText("Import Excel REF codes"), file);
    expect(await screen.findByRole("alert")).toHaveTextContent("The spreadsheet must be under 10 MB.");
  });

  it("pages through lost bales and exports the page on screen", async () => {
    const files = captureDownloads();
    const page = open((api) =>
      api.get(`${BASE}/lost`, ({ query }) =>
        query.get("afterId") === "31"
          ? { rows: [lost(32, null)], nextAfterId: null }
          : { rows: [lost(31, "Yard")], nextAfterId: 31 }
      )
    );
    await page.user.click(screen.getByRole("button", { name: "Mark as lost" }));
    expect(await screen.findByRole("link", { name: "REF31" })).toHaveAttribute(
      "href",
      "/factory/barcode-lookup?ref=REF31"
    );
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("link", { name: "REF32" })).toBeInTheDocument();
    expect(screen.getByText("Unknown")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Export this page" }));
    await waitFor(() => expect(files).toHaveLength(1));
    expect(files[0].name).toBe("Lost-bales-page-2.xlsx");
    expect((await workbookRows(files[0]))[1].slice(0, 3)).toEqual(["REF32", "A1", "Shirts"]);
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("link", { name: "REF31" })).toBeInTheDocument();
  });

  it("offers a retry when the lost list cannot load", async () => {
    let answer: unknown = respond(500, { message: "down" });
    const page = open((api) => api.get(`${BASE}/lost`, () => answer));
    await page.user.click(screen.getByRole("button", { name: "Mark as lost" }));
    const retry = await screen.findByRole("button", { name: "Retry lost list" });
    answer = { rows: [], nextAfterId: null };
    await page.user.click(retry);
    expect(await screen.findByText("No lost bales on this page.")).toBeInTheDocument();
  });

  it("switches the voucher page to stock transfer only for users who may transfer", async () => {
    const page = renderPage(<FactoryVouchers />, {
      company: { id: 1, companyType: "factory" },
      appMode: "factory",
      axe: FACTORY_AXE,
      api: (api) =>
        api.get(BASE, []).get(`${BASE}/options`, OPTIONS).get(`${BASE}/lost`, { rows: [], nextAfterId: null }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Stock Transfer" }));
    expect(await screen.findByLabelText(/Paste REF codes/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Vouchers" }));
    await waitFor(() => expect(screen.queryByLabelText(/Paste REF codes/)).toBeNull());
  });
});
