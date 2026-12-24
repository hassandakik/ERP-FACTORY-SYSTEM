/** Re-entering wipers and garbage bales under a chosen date: build the list, create, print, and clear old stock. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import WipersReEntry from "@/pages/factory/wipersreentry/WipersReEntry";
import { PRIORITY_PRINT_BATCH_URL as PRINT } from "@/lib/priorityPrintPreflight";
import * as zebra from "@/lib/zebraPrint";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { factoryFullAccess } from "../pageMocks";
import { captureDownloads, sheetRows } from "../settings/workbooks";

const ENTRY = "/api/factory/stock-entry";
const product = (id: number, name: string, extra: object = {}) => ({
  id,
  name,
  code: `C${id}`,
  articleCode: `A${id}`,
  categoryId: 1,
  active: true,
  weightPerBaleKg: "40",
  ...extra,
});
const bale = (id: number, extra: object = {}) => ({
  id,
  referenceNumber: `REF${id}`,
  productName: "Wiper White",
  articleCode: "A1",
  weightKg: "40",
  stockEntryDate: "2026-02-01",
  ...extra,
});

function open(options: RenderPageOptions = {}, hidden: string[] = []) {
  return renderPage(<WipersReEntry />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get("/api/factory/my-access", { ...factoryFullAccess(), hiddenCostFields: hidden });
      api.get("/api/factory/categories", [
        { id: 1, name: "Wipers" },
        { id: 2, name: "Garbage" },
        { id: 3, name: "Shirts" },
      ]);
      api.get("/api/factory/bale-products", [
        product(1, "White"),
        product(2, "Mixed", { categoryId: 2, weightPerBaleKg: null, articleCode: null }),
        product(3, "Polo", { categoryId: 3 }),
        product(4, "Old wiper", { active: false }),
      ]);
      api.get("/api/locations", [
        { id: 5, name: "Main Store", active: true },
        { id: 6, name: "Closed Store", active: false },
      ]);
      api.get("/api/factory/workers", [
        { id: 8, fullName: "Rana" },
        { id: 9, name: "Omar" },
      ]);
      api.get("/api/factory/bales", [
        {
          bale: { id: 41, referenceNumber: "OLD41", category: "Wipers", status: "IN_STOCK", weightKg: "30" },
          product: {},
        },
        {
          bale: { id: 42, referenceNumber: "OLD42", productName: "Garbage mix", status: null, weightKg: null },
          product: {},
        },
        { bale: { id: 43, referenceNumber: "OLD43", productName: "Polo", weightKg: "10" }, product: {} },
      ]);
      api.get("/api/factory/label-design-colors", [{ id: 1, slug: "red", label: "Red", colorHex: "#f00" }]);
      api.get("/api/excel-export/appearance", { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "F" });
      api.post(PRINT, ({ body }) => ({
        results: (body as { items: Array<{ baleId: number }> }).items.map(({ baleId }) => ({
          baleId,
          referenceNumber: `REF${baleId}`,
          priorityAllocation: null,
        })),
      }));
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof open>;
const pick = async (page: Page, select: HTMLElement, option: string) => {
  await page.user.click(select);
  await page.user.click(await screen.findByRole("option", { name: option }));
};
async function createOne(page: Page) {
  await page.user.type(await screen.findByTestId("input-product-search"), "white{Enter}");
  fireEvent.change(screen.getByLabelText(/Entry Date/), { target: { value: "2026-02-01" } });
  await pick(page, screen.getByTestId("select-location"), "Main Store");
  await page.user.click(screen.getByTestId("button-submit"));
  await page.user.click(await screen.findByTestId("button-confirm-submit"));
}

let written: string[] = [];
beforeEach(() => {
  written = [];
  localStorage.clear();
  const frame = document.body.appendChild(document.createElement("iframe"));
  const popup = frame.contentWindow;
  if (!popup) throw new Error("no print window");
  vi.spyOn(popup.document, "write").mockImplementation((html) => void written.push(String(html)));
  vi.spyOn(popup, "focus").mockImplementation(() => undefined);
  Object.assign(popup, { print: vi.fn() });
  vi.spyOn(window, "open").mockReturnValue(popup);
});
afterEach(() => {
  vi.restoreAllMocks();
  document.querySelectorAll("iframe").forEach((frame) => frame.remove());
});

describe("wipers re-entry", () => {
  it("builds the list from wipers only, asks for a location, and creates bales under the chosen date", async () => {
    let answer: object = respond(400, { message: "Period closed" });
    const page = open({ api: (api) => api.post(ENTRY, () => answer) });
    const search = await screen.findByTestId("input-product-search");
    await page.user.click(search);
    await screen.findByTestId("option-product-1");
    expect(screen.queryByTestId("option-product-3")).toBeNull();
    expect(screen.queryByTestId("option-product-4")).toBeNull();
    await page.user.click(screen.getByTestId("option-product-1"));
    await page.user.type(search, "mixed{Enter}");
    await page.user.type(search, "mixed{Enter}");
    const mixed = within(await screen.findByTestId("row-cart-2"));
    expect(mixed.getByLabelText("Qty")).toHaveValue("2");
    expect(mixed.getByText("50 kg")).toBeInTheDocument();
    const white = within(screen.getByTestId("row-cart-1"));
    await page.user.click(white.getByRole("button", { name: "Add" }));
    await page.user.click(white.getByRole("button", { name: "Decrease" }));
    await page.user.click(white.getByRole("button", { name: "Decrease" }));
    expect(white.getByLabelText("Qty")).toHaveValue("1");
    fireEvent.change(white.getByLabelText("Qty"), { target: { value: "0" } });
    fireEvent.change(white.getByLabelText("Qty"), { target: { value: "3" } });
    fireEvent.change(white.getByLabelText("Weight/Bale (kg)"), { target: { value: "41.5" } });
    fireEvent.blur(white.getByLabelText("Weight/Bale (kg)"));
    await pick(page, screen.getByRole("combobox", { name: "Default Worker (optional)" }), "Omar");
    await pick(page, white.getByRole("combobox", { name: "Worker" }), "Rana");
    await page.user.click(mixed.getByRole("button", { name: "Remove" }));
    expect(screen.getByTestId("text-total-qty")).toHaveTextContent("3");
    expect(screen.getByTestId("text-total-kg")).toHaveTextContent("124.5 kg");

    const date = screen.getByLabelText(/Entry Date/);
    fireEvent.change(date, { target: { value: "" } });
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByText("Entry date is required")).toBeInTheDocument();
    fireEvent.change(date, { target: { value: "2026-02-01" } });
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByText("Warehouse location is required")).toBeInTheDocument();
    await pick(page, screen.getByTestId("select-location"), "Main Store");
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByTestId("text-confirm-location")).toHaveTextContent("Main Store");
    await page.user.click(screen.getByTestId("button-confirm-submit"));
    expect(await screen.findByText("Period closed")).toBeInTheDocument();
    answer = { bales: [bale(71), bale(72), bale(73)] };
    await page.user.click(screen.getByTestId("button-confirm-submit"));
    expect(await screen.findByTestId("text-result-qty")).toHaveTextContent("3");
    expect(screen.getByTestId("text-result-weight")).toHaveTextContent("120 kg");
    expect(page.sent("POST", ENTRY)[1]).toMatchObject({
      items: [{ productId: 1, quantity: 3, weightPerBale: "41.5", finalizedBy: 8 }],
      erpLocationId: 5,
      entryDate: "2026-02-01",
    });
  });

  it("removes old bales only with a supervisor's sign-in", async () => {
    let answer: object = respond(403, { message: "Wrong supervisor password" });
    const page = open({ api: (api) => api.post(`${ENTRY}/remove`, () => answer) });
    await page.user.click(await screen.findByText(/Current Wipers Stock Cleanup/));
    await screen.findByTestId("row-cleanup-bale-41");
    expect(screen.queryByTestId("row-cleanup-bale-43")).toBeNull();
    await page.user.click(screen.getByTestId("button-select-all-cleanup"));
    await page.user.click(screen.getByTestId("button-select-all-cleanup"));
    expect(screen.queryByLabelText("Supervisor Username")).toBeNull();
    await page.user.click(screen.getByTestId("row-cleanup-bale-41"));
    await page.user.click(screen.getByTestId("row-cleanup-bale-42"));
    await page.user.click(screen.getByTestId("row-cleanup-bale-41"));
    expect(screen.getByTestId("button-remove-selected")).toBeDisabled();
    await page.user.type(screen.getByLabelText("Supervisor Username"), "boss");
    await page.user.type(screen.getByLabelText("Supervisor Password"), "test-only");
    await page.user.click(screen.getByRole("button", { name: "Remove 1 Bale" }));
    expect(await screen.findByText("Wrong supervisor password")).toBeInTheDocument();
    answer = { removed: 1 };
    await page.user.click(screen.getByRole("button", { name: "Remove 1 Bale" }));
    expect(await screen.findByText("1 bales removed from stock")).toBeInTheDocument();
    expect(screen.queryByLabelText("Supervisor Password")).toBeNull();
    expect(page.sent("POST", `${ENTRY}/remove`)[1]).toMatchObject({
      baleIds: [42],
      supervisorUsername: "boss",
      reason: "Wipers stock cleanup before re-entry",
    });
  });

  it("prints every format, choosing an A4 design first, and exports the created bales", async () => {
    const page = open({ api: (api) => api.post(ENTRY, { bales: [bale(71)] }) });
    await createOne(page);
    for (const format of ["a5", "sticker"]) {
      await page.user.click(await screen.findByTestId(`button-print-${format}`));
      await waitFor(() => expect(written.at(-1)).toContain("REF71"));
      written = [];
    }
    for (const button of ["button-print-a4", "button-print-all"]) {
      await page.user.click(screen.getByTestId(button));
      const design = within(await screen.findByRole("dialog", { name: "Choose Label Design" }));
      expect(written).toEqual([]);
      await page.user.click(design.getByRole("button", { name: "Red" }));
      await waitFor(() => expect(written.join("")).toContain("REF71"));
      written = [];
    }
    localStorage.setItem("label_paper_format", "A5");
    await page.user.click(screen.getByTestId("button-print-all"));
    await waitFor(() => expect(written.join("")).toContain("REF71"));

    const saved = captureDownloads();
    await page.user.click(screen.getByTestId("button-export-csv"));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    expect(saved[0].name).toBe("wipers-re-entry-2026-02-01.xlsx");
    expect(JSON.stringify(await sheetRows(saved[0].blob))).toContain("REF71");
  });

  it("falls back to the browser when the Zebra printer fails, and prints nothing when preparation is refused", async () => {
    let refuse = false;
    const page = open({
      api: (api) => {
        api.post(ENTRY, { bales: [bale(71)] });
        api.get("/api/excel-export/appearance", respond(500, {}));
        api.post(PRINT, () =>
          refuse
            ? respond(409, { message: "Loading changed" })
            : { results: [{ baleId: 71, referenceNumber: "REF71", priorityAllocation: null }] }
        );
      },
    });
    await createOne(page);
    vi.spyOn(zebra, "isZebraMode").mockReturnValue(true);
    const raw = vi
      .spyOn(zebra, "printRawZpl")
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Offline"));
    await page.user.click(await screen.findByTestId("button-print-sticker"));
    expect(await screen.findByText("Labels sent to Zebra printer")).toBeInTheDocument();
    expect(written).toEqual([]);
    await page.user.click(screen.getByTestId("button-print-sticker"));
    expect(await screen.findByText(/Offline — using browser print/)).toBeInTheDocument();
    expect(raw.mock.calls[0][0]).toContain("REF71");
    expect(written.join("")).toContain("REF71");
    written = [];
    refuse = true;
    for (const button of ["button-print-a5", "button-print-all"]) {
      await page.user.click(screen.getByTestId(button));
      expect((await screen.findAllByText("Priority print preparation failed")).length).toBeGreaterThan(0);
    }
    expect(written).toEqual([]);
    await page.user.click(screen.getByTestId("button-export-csv"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
  });

  it("opens only the sections this person may use", async () => {
    const page = open({ route: "/factory/wipers-re-entry" }, ["hide_tab_relabeling_wipers"]);
    await waitFor(() => expect(page.path()).toBe("/factory/bale-relabeling"));
  });

  it("goes to bale relabeling from its tab", async () => {
    const page = open({ route: "/factory/wipers-re-entry" });
    await page.user.click(await screen.findByTestId("tab-relabeling"));
    expect(page.path()).toBe("/factory/bale-relabeling");
  });
});
