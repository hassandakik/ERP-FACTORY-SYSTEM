/** A supplier partner's container on its own page: figures, editing, offloading and exports. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import ContainerDetailPage from "@/pages/container-detail-page/ContainerDetailPage";
import { captureDownloads } from "../downloads";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const CONTAINER = "/api/sp/containers/61";

/** GET /api/sp/containers/:id for a container still on the water. */
const container = (over: object = {}) => ({
  id: 61,
  companyId: 1,
  supplierId: 7,
  supplierName: "Coast Trading",
  containerNumber: "MSKU61",
  invoiceNumber: "INV-61",
  invoiceDate: "2026-03-02",
  invoiceTotalUsd: "215.00",
  discountPct: "10.00",
  freightEstimateUsd: "30.00",
  surchargeUsd: "5.00",
  fumigationUsd: null,
  documentChargesUsd: null,
  notes: "Handle with care",
  status: "open",
  lines: [
    { id: 1, articleCode: "A1", description: "Shirts", qty: "10.000", unitRateUsd: "20.0000" },
    { id: 2, articleCode: "B1", description: null, qty: "2.500", unitRateUsd: "0.0000" },
  ],
  prepaid: [],
  offload: null,
  offloadCharges: [],
  movements: [],
  ...over,
});

async function openContainer(body: object = container(), options: RenderPageOptions = {}) {
  const page = renderPage(<ContainerDetailPage />, {
    route: "/containers/61",
    path: "/containers/:id",
    company: { companyType: "supplier_partner" },
    ...options,
    api: (api) => {
      api.get(CONTAINER, body);
      api.get("/api/suppliers", [
        { id: 7, legalName: "Coast Trading", code: "COAST" },
        { id: 8, legalName: "Harbour Goods", code: "HARB" },
      ]);
      api.get("/api/locations", [{ id: 3, name: "Main Warehouse" }]);
      api.get("/api/sp/setup/status", { accounts: [], bankAccounts: [] });
      options.api?.(api);
    },
  });
  await screen.findAllByText(/(MSKU|ERP|INV-|#)61/);
  return page;
}
type Page = Awaited<ReturnType<typeof openContainer>>;

const action = async (page: Page, name: string) => {
  await page.user.click(screen.getByTestId("button-actions-dropdown"));
  await page.user.click(await screen.findByRole("menuitem", { name }));
  return within(await screen.findByRole("dialog"));
};
const amountBeside = (label: string) => screen.getByText(label).parentElement;

afterEach(() => window.history.replaceState(null, "", "/"));

describe("the figures", () => {
  it("takes the discount off the lines and adds the invoice charges", async () => {
    await openContainer();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Container MSKU61");
    expect(screen.getByTestId("badge-sp-status-61")).toHaveTextContent("OTW");
    expect(screen.getByTestId("row-sp-line-1")).toHaveTextContent(/Shirts10.*18.*180/);
    expect(screen.getByTestId("row-sp-line-2")).toHaveTextContent(/^B12\.5/);
    expect(amountBeside("Discount (10.00%)")).toHaveTextContent("-$20.00");
    expect(amountBeside("Charges Total")).toHaveTextContent("$35.00");
    expect(amountBeside("Total Qty")).toHaveTextContent("12.5");
    expect(amountBeside("Grand Total (Recorded Invoice)")).toHaveTextContent("$215.00");
    expect(screen.getByRole("row", { name: /^Total Charges/ })).toHaveTextContent("$35.00");
    expect(screen.getByText("Handle with care")).toBeInTheDocument();
    expect(screen.queryByText("Prepaid Charges")).toBeNull();
  });

  it("shows what was prepaid and what the offload cost", async () => {
    const page = await openContainer(
      container({
        status: "offloaded",
        containerNumber: null,
        freightEstimateUsd: "0",
        surchargeUsd: null,
        discountPct: "0",
        notes: null,
        prepaid: [
          {
            id: 5,
            chargeType: "duty_fee",
            notes: null,
            agentName: "Atlas",
            amountPaidUsd: "40.00",
            prepaidDate: "2026-03-05",
          },
          { id: 6, chargeType: "transport", notes: null, agentName: null, amountPaidUsd: "15.00", prepaidDate: null },
        ],
        offload: { id: 9, offloadDate: "2026-03-20" },
        offloadCharges: [
          { id: 11, chargeType: "paid_now", description: "Crane", amountUsd: "12.00" },
          { id: 12, chargeType: null, description: null, amountUsd: "8.00" },
        ],
      })
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Container INV-61");
    expect(screen.getByTestId("badge-sp-status-61")).toHaveTextContent("OFFLOADED");
    expect(screen.getByRole("row", { name: /^duty fee/ })).toHaveTextContent("duty feeAtlas$40.002026-03-05");
    expect(screen.getByRole("row", { name: /^transport/ })).toHaveTextContent("transport—$15.00—");
    expect(screen.getByRole("row", { name: /^paid now/ })).toHaveTextContent("Crane$12.00");
    expect(screen.getByRole("row", { name: /\$8\.00$/ })).toHaveTextContent("——$8.00");
    expect(screen.queryByText("Extra Charges")).toBeNull();
    // An offloaded container can no longer be changed or offloaded again.
    await page.user.click(screen.getByTestId("button-actions-dropdown"));
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("says when there are no lines and no offload charges", async () => {
    await openContainer(
      container({
        lines: [],
        containerNumber: null,
        invoiceNumber: "",
        status: "offloaded",
        offload: { id: 9, offloadDate: "2026-03-20" },
      })
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Container #61");
    expect(screen.getByText("No line items")).toBeInTheDocument();
    expect(screen.getByText("No charges recorded.")).toBeInTheDocument();
  });

  it("offers a reader no changes", async () => {
    await openContainer(container(), { role: "View Only" });
    expect(screen.queryByTestId("button-actions-dropdown")).toBeNull();
    expect(screen.getByTestId("button-export-dropdown")).toBeInTheDocument();
  });

  it("falls back to the ordinary container page when it is not a partner's container", async () => {
    const page = await openContainer(respond(404, { message: "Container not found" }), {
      api: (api) =>
        api.get("/api/containers/61", {
          container: {
            id: 61,
            containerNumber: "ERP61",
            status: "OTW",
            supplierId: 7,
            itemsTotal: "0",
            chargesTotal: "0",
            grandTotal: "0",
          },
          pos: [],
          charges: [],
        }),
    });
    expect(await screen.findByText(/ERP61/)).toBeInTheDocument();
    page.unmount();
    window.history.replaceState(null, "", "/containers/61?src=erp");
    const tagged = await openContainer(container(), {
      api: (api) =>
        api.get("/api/containers/61", {
          container: {
            id: 61,
            containerNumber: "ERP61",
            status: "OTW",
            supplierId: 7,
            itemsTotal: "0",
            chargesTotal: "0",
            grandTotal: "0",
          },
          pos: [],
          charges: [],
        }),
    });
    expect(await screen.findByText(/ERP61/)).toBeInTheDocument();
    expect(tagged.api.callsTo("GET", CONTAINER)).toEqual([]);
  });
});

it("can be read again after a failed load, without looking for another container", async () => {
  const page = renderPage(<ContainerDetailPage />, {
    route: "/containers/61",
    path: "/containers/:id",
    company: { companyType: "supplier_partner" },
    api: (api) => api.get(CONTAINER, respond(403, { message: "No access" })),
  });
  const again = await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 });
  expect(page.api.callsTo("GET", "/api/containers/61")).toEqual([]);
  page.api.get(CONTAINER, container());
  await page.user.click(again);
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Container MSKU61");
}, 15000);

describe("editing", () => {
  it("sends the invoice as edited and keeps the dialog on a refusal", async () => {
    const page = await openContainer(container(), {
      api: (api) => api.patch(CONTAINER, respond(409, { message: "Period is closed" })),
    });
    const dialog = await action(page, "Edit Container");
    await choose(page, dialog.getByRole("combobox", { name: "Supplier" }), "Harbour Goods");
    expect(dialog.getByRole("textbox", { name: /^Supplier Name/ })).toHaveValue("Harbour Goods");
    await fill(dialog.getByRole("textbox", { name: "Invoice Number" }), "");
    await page.user.click(dialog.getByRole("button", { name: "Save Changes" }));
    expect(await dialog.findByText("Required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await fill(dialog.getByRole("textbox", { name: "Invoice Number" }), "INV-62");
    await fill(dialog.getByRole("textbox", { name: /^Container No/ }), "MSKU62");
    await fill(dialog.getByLabelText("Invoice Date"), "2026-03-03");
    await fill(dialog.getByRole("textbox", { name: "Invoice Total (USD)" }), "220.50");
    await fill(dialog.getByRole("textbox", { name: "Discount %" }), "5");
    await fill(dialog.getByRole("textbox", { name: "Freight Estimate (USD)" }), "31");
    await fill(dialog.getByRole("textbox", { name: /^Notes/ }), "Checked");
    await page.user.click(dialog.getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    page.api.patch(CONTAINER, container());
    await page.user.click(dialog.getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("PATCH", CONTAINER).at(-1)).toEqual({
      supplierId: 8,
      supplierName: "Harbour Goods",
      containerNumber: "MSKU62",
      invoiceNumber: "INV-62",
      invoiceDate: "2026-03-03",
      invoiceTotalUsd: "220.50",
      discountPct: "5",
      freightEstimateUsd: "31",
      notes: "Checked",
    });
  });

  it("changes nothing when cancelled", async () => {
    const page = await openContainer(
      container({ supplierId: null, containerNumber: null, invoiceDate: null, notes: null, discountPct: null })
    );
    expect(screen.getByText(/^Invoice INV-61/)).toHaveTextContent("—");
    const dialog = await action(page, "Edit Container");
    expect(dialog.getByRole("textbox", { name: "Discount %" })).toHaveValue("0");
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });
});

it("offloads into the chosen location and reads the container again", async () => {
  const page = await openContainer(container(), { api: (api) => api.post("/api/sp/offload", respond(201, { id: 9 })) });
  const dialog = await action(page, "Offload Container");
  await page.user.click(dialog.getByRole("button", { name: "Confirm Offload" }));
  expect((await screen.findAllByText("Select a location")).length).toBeGreaterThan(0);
  expect(page.writes()).toEqual([]);
  await choose(page, dialog.getByRole("combobox", { name: "Offload Location" }), "Main Warehouse");
  await fill(dialog.getByLabelText("Offload Date"), "2026-03-20");
  page.api.get(CONTAINER, container({ status: "offloaded", offload: { id: 9, offloadDate: "2026-03-20" } }));
  await page.user.click(dialog.getByRole("button", { name: "Confirm Offload" }));
  expect(await screen.findByText("Offload Summary")).toHaveTextContent("2026-03-20");
  expect(page.sent("POST", "/api/sp/offload")).toEqual([
    { containerId: 61, offloadDate: "2026-03-20", locationId: "3", chargeLines: [] },
  ]);
});

describe("exports", () => {
  const exportAs = async (page: Page, name: RegExp) => {
    await page.user.click(screen.getByTestId("button-export-dropdown"));
    await page.user.click(await screen.findByRole("menuitem", { name }));
  };

  it("writes the priced workbook, and one without any cost", async () => {
    const downloads = captureDownloads();
    const { read } = await import("@/lib/excelHelper");
    const page = await openContainer();
    await exportAs(page, /\(Full\)/);
    await waitFor(() => expect(downloads.files).toHaveLength(1), { timeout: 10000 });
    await exportAs(page, /No Cost/);
    await waitFor(() => expect(downloads.files).toHaveLength(2), { timeout: 10000 });
    const [full, plain] = await Promise.all(
      downloads.files.map(async ({ blob }) => read(await blob.arrayBuffer(), { type: "array" }))
    );
    expect(full.SheetNames).toEqual(["Container Items", "Extra Charges", "Summary"]);
    const text = (book: typeof full) =>
      JSON.stringify(book.SheetNames.map((name) => book.Sheets[name].getSheetValues()));
    expect(text(full)).toContain("Coast Trading");
    expect(text(full)).toContain("180");
    expect(text(plain)).toContain("CONTAINER: MSKU61");
    for (const cost of ["180", "215", "18"]) expect(text(plain)).not.toContain(cost);
    downloads.restore();
  }, 25000);

  it("prints, and says when a workbook could not be made", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    const make = vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      throw new Error("Out of space");
    });
    const page = await openContainer();
    await exportAs(page, /PDF/);
    expect(print).toHaveBeenCalledTimes(1);
    await exportAs(page, /No Cost/);
    expect(await screen.findByText("Out of space")).toBeInTheDocument();
    make.mockRestore();
    print.mockRestore();
  });
});
