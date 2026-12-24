/** REF SACs cut from a master bale: generating, pricing, voiding and printing their labels. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ConfirmHost } from "@/components/ConfirmHost";
import FactoryRefSacPanel from "@/pages/factory/bales-hub/FactoryRefSacPanel";
import type { RefSacPage, RefSacRow } from "@shared/factoryRefSacContracts";
import type { RefSacLabel } from "@shared/factoryRefSacLabels";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const URL = "/api/factory/master-bales/1/ref-sacs";
const sack = (id: number, over: Partial<RefSacRow> = {}): RefSacRow => ({
  id,
  referenceNumber: `REFSAC-${id}`,
  weightKg: "10.5",
  sellingPrice: "20.00",
  currencyCode: "USD",
  createdAt: "2026-01-01",
  voidedAt: null,
  soldSaleId: null,
  ...over,
});
const list = (over: Partial<RefSacPage> = {}): RefSacPage => ({
  master: { id: 1, referenceNumber: "MB-1", originalWeightKg: "100" },
  allocatedWeightKg: "42",
  remainingWeightKg: "58",
  availableCount: 2,
  soldCount: 1,
  availableValue: [
    { currencyCode: "USD", sellingValue: "40" },
    { currencyCode: "ZMW", sellingValue: "7" },
  ],
  rows: [sack(1), sack(2, { currencyCode: "ZMW" }), sack(3, { voidedAt: "2026-01-02" }), sack(4, { soldSaleId: 90 })],
  page: 1,
  hasMore: true,
  canManage: true,
  ...over,
});
const label = (id: number, price: RefSacLabel["price"] = null): RefSacLabel => ({
  referenceNumber: `REFSAC-${id}`,
  masterReference: "MB-1",
  companyName: "Dakzo & Co",
  productName: "Shirts <A>",
  articleCode: "SH",
  weightKg: "10.500",
  price,
  barcodeSvg: "<svg></svg>",
});
const job = (labels: RefSacLabel[], over: object = {}) => ({
  masterReference: "MB-1",
  layout: "sticker",
  includePrice: false,
  labels,
  ...over,
});
const onClose = vi.fn();
const open = (options: RenderPageOptions = {}) =>
  renderPage(
    <>
      <FactoryRefSacPanel
        companyId={1}
        canManage
        onClose={onClose}
        master={{
          id: 1,
          referenceNumber: "MB-1",
          productId: 7,
          productName: "Shirts",
          productCode: "SH",
          locationId: 3,
          locationName: "Main Yard",
          originalWeightKg: "100",
          allocatedWeightKg: "42",
          remainingWeightKg: "58",
          sackCount: 4,
          businessDate: "2026-01-01",
          notes: null,
        }}
      />
      <ConfirmHost />
    </>,
    {
      appMode: "factory",
      ...options,
      api: (api) => {
        api.get(URL, list());
        options.api?.(api);
      },
    }
  );
const rowOf = (reference: string) => within(screen.getByRole("cell", { name: reference }).closest("tr") as HTMLElement);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const fill = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

describe("REF SAC batches", () => {
  it("checks weights and prices, then retries a failed batch under the same id", async () => {
    let answer: object = respond(503, { message: "Connection lost" });
    const page = open({ api: (api) => api.post(URL, () => answer) });
    expect(await screen.findByText(/^\$40\.00 \/ .*7\.00/)).toBeInTheDocument();
    fill("Sack 1 kg", "60");
    expect(screen.getByText(/Each sack needs positive kg/)).toBeInTheDocument();
    fill("Price ($)", "15");
    expect(screen.getByText(/exceeds the remaining master bale weight/)).toBeInTheDocument();
    expect(button("Save")).toBeDisabled();
    fill("Sack 1 kg", "8");
    await page.user.click(button("Add Sack"));
    await page.user.click(button("Remove sack 2"));
    await page.user.click(button("Save"));
    expect(await screen.findByText("Connection lost")).toBeInTheDocument();
    expect(await screen.findByText(/The batch was not confirmed/)).toBeInTheDocument();
    answer = { references: ["REFSAC-1"], createdCount: 1, replayed: true };
    await waitFor(() => expect(button("Retry same batch")).toBeEnabled());
    await page.user.click(button("Retry same batch"));
    expect(await screen.findByText("Previously generated: REFSAC-1")).toBeInTheDocument();
    const [first, second] = page.sent("POST", URL);
    expect(first).toMatchObject({ expectedCompanyId: 1, sacks: [{ weightKg: "8", sellingPrice: "15" }] });
    expect(second).toEqual(first);
    expect(screen.getByLabelText("Sack 1 kg")).toHaveValue("");
    expect(button("Print latest batch (1)")).toBeInTheDocument();
  });

  it("starts a different batch only after a warning", async () => {
    const page = open({ api: (api) => api.post(URL, respond(500, { message: "Not saved" })) });
    await screen.findByText("Generated sacks");
    fill("Sack 1 kg", "8");
    fill("Price ($)", "15");
    await page.user.click(button("Save"));
    await page.user.click(await screen.findByRole("button", { name: "Discard draft / start new" }));
    const box = within(await screen.findByRole("alertdialog"));
    await page.user.click(box.getAllByRole("button").at(-1) as HTMLElement);
    await waitFor(() => expect(screen.getByLabelText("Sack 1 kg")).toHaveValue(""));
    expect(page.sent("POST", URL)).toHaveLength(1);
  });
});

describe("REF SAC list", () => {
  it("changes a price, explaining an invalid one in words", async () => {
    let answer: object = respond(409, { message: "Price changed by someone else" });
    const page = open({ api: (api) => api.patch(`${URL}/2`, () => answer) });
    await screen.findByText("Generated sacks");
    await page.user.click(rowOf("REFSAC-2").getByRole("button", { name: "Edit price" }));
    fill("New selling price (ZMW)", "abc");
    await page.user.click(button("Save price"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /^Enter a nonnegative selling price with up to 2 decimals$/
    );
    fill("New selling price (ZMW)", "25");
    await page.user.click(button("Save price"));
    expect(await screen.findAllByText("Price changed by someone else")).toHaveLength(2);
    answer = {};
    await waitFor(() => expect(button("Save price")).toBeEnabled());
    await page.user.click(button("Save price"));
    expect(await screen.findByText("Selling price updated.")).toBeInTheDocument();
    expect(page.sent("PATCH", `${URL}/2`).at(-1)).toEqual({
      expectedCompanyId: 1,
      sellingPrice: "25",
      expectedSellingPrice: "20.00",
    });
  });

  it("voids an available sack with a reason and leaves sold and voided ones alone", async () => {
    let answer: object = respond(409, { message: "Already sold" });
    const page = open({ api: (api) => api.post(`${URL}/1/void`, () => answer) });
    await screen.findByText("Generated sacks");
    expect(rowOf("REFSAC-3").queryByRole("button")).toBeNull();
    expect(rowOf("REFSAC-4").getByText("Sold (POS #90)")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Select REFSAC-1" }));
    await page.user.click(rowOf("REFSAC-1").getByRole("button", { name: "Void" }));
    await page.user.click(button("Cancel"));
    await page.user.click(rowOf("REFSAC-1").getByRole("button", { name: "Void" }));
    fill("Reason for voiding", "Torn");
    await page.user.click(button("Confirm void and restore kg"));
    expect(await screen.findAllByText("Already sold")).toHaveLength(2);
    answer = {};
    await waitFor(() => expect(button("Confirm void and restore kg")).toBeEnabled());
    await page.user.click(button("Confirm void and restore kg"));
    expect(await screen.findByText(/REF SAC voided/)).toBeInTheDocument();
    expect(page.sent("POST", `${URL}/1/void`).at(-1)).toEqual({ expectedCompanyId: 1, reason: "Torn" });
    expect(button("Print selected (0)")).toBeDisabled();
  });

  it("pages, refreshes and goes back; a viewer sees no controls", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(URL, () => answer) });
    expect(await screen.findByText(/Unable to load REF SACs/, undefined, { timeout: 5000 })).toBeInTheDocument();
    answer = list({ canManage: false, availableValue: [] });
    await page.user.click(button("Refresh"));
    expect(await screen.findByText("Generated sacks")).toBeInTheDocument();
    expect(screen.queryByTestId("ref-sac-generation-form")).toBeNull();
    answer = list({ canManage: false, rows: [], hasMore: false });
    await page.user.click(button("Next"));
    expect(await screen.findByText("No REF SACs generated yet.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", URL).at(-1)?.query.get("page")).toBe("2");
    await page.user.click(button("Previous"));
    expect(await screen.findByText("Page 1")).toBeInTheDocument();
    await waitFor(() => expect(button("Back to master bales")).toBeEnabled());
    await page.user.click(button("Back to master bales"));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("REF SAC labels", () => {
  /** A real, empty window for the print pop-up, whose images decode as told. */
  function popup(width: number) {
    const frame = document.body.appendChild(document.createElement("iframe"));
    // Stands in for a separate pop-up window; titled so the page's axe scan accepts it.
    frame.title = "Print pop-up";
    const win = frame.contentWindow as Window & typeof globalThis;
    Object.defineProperties(win.HTMLImageElement.prototype, {
      decode: { value: () => Promise.resolve(), configurable: true },
      naturalWidth: { value: width, configurable: true },
      naturalHeight: { value: width, configurable: true },
    });
    const print = vi.spyOn(win, "print").mockImplementation(() => undefined);
    vi.spyOn(win, "focus").mockImplementation(() => undefined);
    vi.spyOn(win, "close").mockImplementation(() => undefined);
    return { win, print, frame };
  }

  it("prints the selected sacks only when every barcode is ready", async () => {
    let answer: object = job([label(2)]);
    const page = open({ api: (api) => api.post(`${URL}/labels`, () => answer) });
    await screen.findByText("Generated sacks");
    await page.user.click(button("Select available on page"));
    await page.user.click(screen.getByRole("checkbox", { name: "Select REFSAC-2" }));
    await page.user.click(button("Print selected (1)"));
    expect(await screen.findByText("Prepared label references did not match the selection.")).toBeInTheDocument();
    answer = job([label(1)]);
    await page.user.click(button("Print selected (1)"));
    expect(await screen.findByText("1 label(s) prepared.")).toBeInTheDocument();
    expect(page.sent("POST", `${URL}/labels`).at(-1)).toEqual({
      expectedCompanyId: 1,
      layout: "sticker",
      includePrice: false,
      selection: "selected",
      references: ["REFSAC-1"],
    });

    const windowOpen = vi.spyOn(window, "open").mockReturnValue(null);
    await page.user.click(button("Print / Save PDF"));
    expect(await screen.findByText("Allow pop-ups, then click Print again.")).toBeInTheDocument();
    const empty = popup(0);
    windowOpen.mockReturnValue(empty.win);
    await page.user.click(button("Print / Save PDF"));
    expect(await screen.findByText("A barcode image is empty.")).toBeInTheDocument();
    expect(empty.print).not.toHaveBeenCalled();
    const ready = popup(200);
    windowOpen.mockReturnValue(ready.win);
    await page.user.click(button("Print / Save PDF"));
    expect(await screen.findByText(/Print dialog opened/)).toBeInTheDocument();
    expect(ready.print).toHaveBeenCalledTimes(1);
    const sticker = ready.win.document.querySelector(".ref-sac-label");
    expect(sticker).toHaveTextContent("Dakzo & Co REF SAC Shirts <A> SH10.5 KG REFSAC-1 MASTER BALE MB-1");
    empty.frame.remove();
    ready.frame.remove();
    await page.user.click(button("Close preview"));
    expect(screen.queryByText(/Preview —/)).toBeNull();
    await page.user.click(button("Clear selection"));
    expect(button("Print selected (0)")).toBeDisabled();
  });

  it("prepares A4 sheets with prices and refuses an answer that left them out", async () => {
    const price = { sellingPrice: "20.00", currencyCode: "USD" };
    let answer: object = job([label(1)], { layout: "a4", includePrice: true });
    const page = open({ api: (api) => api.post(`${URL}/labels`, () => answer) });
    await screen.findByText("Generated sacks");
    await page.user.selectOptions(screen.getByLabelText("Paper format"), "a4");
    await page.user.click(screen.getByRole("checkbox", { name: "Include selling price" }));
    await page.user.click(button("Print all available (2)"));
    expect(await screen.findByText("Prepared label data did not match the request.")).toBeInTheDocument();
    answer = job(
      Array.from({ length: 11 }, (_, index) => label(index + 1, price)),
      { layout: "a4", includePrice: true }
    );
    await page.user.click(button("Print all available (2)"));
    expect(await screen.findByText(/Previewing 3 of 11 labels/)).toBeInTheDocument();
    const sheet = popup(200);
    vi.spyOn(window, "open").mockReturnValue(sheet.win);
    await page.user.click(button("Print / Save PDF"));
    expect(await screen.findByText(/Print dialog opened/)).toBeInTheDocument();
    expect(sheet.win.document.querySelectorAll(".sheet")).toHaveLength(2);
    expect(sheet.win.document.querySelector(".price")).toHaveTextContent("$20");
    sheet.frame.remove();
  });

  it("sends stickers to a Zebra printer and warns before a retry", async () => {
    const print = vi.fn().mockRejectedValueOnce(new Error("Printer offline.")).mockResolvedValue(undefined);
    vi.stubGlobal("qz", {
      // QZ 2.2 setup hooks the unsigned (legacy ZPL) connection also installs.
      api: { setSha256Type: () => undefined },
      security: {
        setCertificatePromise: () => undefined,
        setSignatureAlgorithm: () => undefined,
        setSignaturePromise: () => undefined,
      },
      websocket: { isActive: () => true, disconnect: async () => undefined },
      configs: { create: (name: string) => name },
      print,
    });
    const page = open({
      api: (api) => {
        localStorage.setItem("LABEL_PRINT_MODE", "ZEBRA_RAW");
        localStorage.setItem("LABEL_PRINTER_NAME", "ZD420");
        api.post(`${URL}/labels`, job([label(1)]));
      },
    });
    await screen.findByText("Generated sacks");
    await page.user.click(rowOf("REFSAC-1").getByRole("button", { name: "Print label" }));
    await page.user.click(await screen.findByRole("button", { name: "Send to Zebra" }));
    expect(await screen.findByText(/Printer offline. Check the printer before retrying/)).toBeInTheDocument();
    await waitFor(() => expect(button("Send to Zebra")).toBeEnabled());
    await page.user.click(button("Send to Zebra"));
    expect(await screen.findByText("Label job sent to the configured Zebra printer.")).toBeInTheDocument();
    expect(print).toHaveBeenLastCalledWith("ZD420", [
      expect.objectContaining({ data: expect.stringMatching(/^\^XA[\s\S]*\^XZ$/) }),
    ]);
    vi.unstubAllGlobals();
  });
});
