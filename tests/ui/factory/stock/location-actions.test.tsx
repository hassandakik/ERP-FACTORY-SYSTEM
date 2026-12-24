/**
 * Location Inventory actions: rename and delete a location, remove bales from
 * stock with supervisor approval, and reprint a product's bale labels, each with
 * the exact request; incomplete forms send nothing.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond, type RenderedPage } from "../../pageHarness";
import * as zebra from "@/lib/zebraPrint";
import { capturePrints } from "../downloads";
import { openLocations, openMain } from "./locationFixtures";

const REMOVE_URL = "/api/factory/stock-entry/remove-by-product";
const PREFLIGHT_URL = "/api/factory/customer-orders/loading-list/automatic-print-preflight-batch";
const REPRINT_URL = "/api/bale-label-prints/reprint";

afterEach(() => vi.restoreAllMocks());

async function manageMain(page: RenderedPage) {
  await page.user.click(await screen.findByTestId("button-rename-location-11"));
  return within(await screen.findByRole("dialog", { name: "Manage Location" }));
}

describe("Rename and delete a location", () => {
  it("renames a location with the trimmed name", async () => {
    const page = openLocations({ api: (api) => api.patch("/api/locations/:id", { id: 11, name: "Main Hall" }) });
    const box = await manageMain(page);
    const input = box.getByTestId("input-rename-location");
    expect(input).toHaveValue("Main");
    await page.user.clear(input);
    expect(box.getByTestId("button-rename-confirm")).toBeDisabled();
    await page.user.type(input, "   ");
    expect(box.getByTestId("button-rename-confirm")).toBeDisabled();
    await page.user.type(input, "{Enter}");
    expect(page.writes()).toEqual([]);

    await page.user.type(input, "Main Hall ");
    await page.user.click(box.getByTestId("button-rename-confirm"));
    await waitFor(() => expect(page.sent("PATCH", "/api/locations/11")).toEqual([{ name: "Main Hall" }]));
    expect(await screen.findByText('Renamed to "Main Hall".')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("renames the open location with Enter and reports a refusal", async () => {
    const page = await openMain({
      api: (api) => api.patch("/api/locations/:id", respond(409, { message: "Name already used" })),
    });
    await page.user.click(screen.getByTestId("button-rename-selected-location"));
    const input = await screen.findByTestId("input-rename-location");
    await page.user.type(input, " 2{Enter}");
    await waitFor(() => expect(page.sent("PATCH", "/api/locations/11")).toEqual([{ name: "Main 2" }]));
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    expect(screen.getByText("Rename failed")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-rename-cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("deletes a location only after confirmation", async () => {
    const page = openLocations({ api: (api) => api.delete("/api/locations/:id", { id: 12, name: "Yard" }) });
    await page.user.click(await screen.findByTestId("button-rename-location-12"));
    await page.user.click(await screen.findByTestId("button-delete-location"));
    const box = within(await screen.findByRole("dialog", { name: "Delete Location" }));
    expect(box.getByText(/safely archives/)).toHaveTextContent(
      "This safely archives Yard. Historical vouchers and transfers stay intact."
    );
    const confirm = box.getByTestId("button-delete-location-confirm");
    expect(confirm).toBeEnabled();
    expect(box.queryByTestId("input-delete-location-confirm")).toBeNull();
    expect(page.writes()).toEqual([]);
    await page.user.click(box.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-location"));
    await page.user.click(screen.getByTestId("button-delete-location-confirm"));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/locations/12", body: undefined }])
    );
    expect(await screen.findByText('"Yard" was archived safely.')).toBeInTheDocument();
  });

  it("explains why a location with stock cannot be deleted", async () => {
    const page = openLocations({
      api: (api) => api.delete("/api/locations/:id", respond(409, { message: "Location still holds 14 bales" })),
    });
    await page.user.click(await screen.findByTestId("button-rename-location-11"));
    await page.user.click(await screen.findByTestId("button-delete-location"));
    await page.user.click(screen.getByTestId("button-delete-location-confirm"));
    expect(await screen.findByText("Location still holds 14 bales")).toBeInTheDocument();
    expect(screen.getByText("Cannot delete location")).toBeInTheDocument();
  });
});

async function openRemove(page: RenderedPage) {
  await page.user.click(within(screen.getByTestId("row-product-7")).getByRole("button", { name: "Remove bales" }));
  return within(await screen.findByRole("dialog", { name: "Remove Bales from Stock" }));
}

describe("Remove bales from stock", () => {
  it("needs supervisor details, caps the quantity and sends the exact removal", async () => {
    const page = await openMain({ api: (api) => api.post(REMOVE_URL, { removed: 3 }) });
    const box = await openRemove(page);
    expect(box.getByText(/Remove bales of/)).toHaveTextContent(
      // 10 in stock, 2 already on a loading: only the 8 available bales can be removed.
      "Remove bales of Shirts from Main. Current stock: 8 bale(s)."
    );
    const qty = box.getByLabelText("Quantity to Remove");
    await page.user.clear(qty);
    await page.user.type(qty, "25");
    // Never more than the available bales.
    expect(qty).toHaveValue("8");
    await page.user.type(qty, "3", { initialSelectionStart: 0, initialSelectionEnd: 2 });
    expect(qty).toHaveValue("3");
    await page.user.type(box.getByLabelText("Reason"), "damaged");
    await page.user.type(box.getByLabelText("Supervisor Username"), "boss");
    const confirm = box.getByRole("button", { name: "Remove 3 Bale(s)" });
    expect(confirm).toBeDisabled();
    expect(page.writes()).toEqual([]);
    await page.user.type(box.getByLabelText("Supervisor Password"), "s3cret");
    await page.user.click(confirm);

    await waitFor(() =>
      expect(page.sent("POST", REMOVE_URL)).toEqual([
        {
          productId: 7,
          locationId: 11,
          qty: 3,
          supervisorUsername: "boss",
          supervisorPassword: "s3cret",
          reason: "damaged",
        },
      ])
    );
    expect(await screen.findByText("3 bale(s) removed from stock.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the form open when the supervisor is refused, and cancels cleanly", async () => {
    const page = await openMain({
      api: (api) => api.post(REMOVE_URL, respond(403, { message: "Supervisor password is wrong" })),
    });
    let box = await openRemove(page);
    await page.user.type(box.getByLabelText("Supervisor Username"), "boss");
    await page.user.type(box.getByLabelText("Supervisor Password"), "nope");
    await page.user.click(box.getByRole("button", { name: "Remove 1 Bale(s)" }));
    expect(await screen.findByText("Supervisor password is wrong")).toBeInTheDocument();
    expect(screen.getByText("Remove failed")).toBeInTheDocument();
    expect(box.getByLabelText("Supervisor Username")).toHaveValue("boss");
    await page.user.click(box.getByTestId("button-delete-cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    box = await openRemove(page);
    expect(box.getByLabelText("Supervisor Username")).toHaveValue("");
  });
});

const BALES = [
  { bale: { id: 501, referenceNumber: "REF-501", quantity: 40, weightKg: "45.25", productName: "Shirts" } },
  {
    bale: { id: 502, baleCode: "BC-502", quantity: 38, weightKg: "44" },
    product: { articleCode: "SH-1", name: "Shirts" },
  },
];

function reprintApi(page: { get: RenderedPage["api"]["get"]; post: RenderedPage["api"]["post"] }) {
  page.get("/api/factory/bales", BALES);
  page.post(PREFLIGHT_URL, ({ body }) => ({
    results: (body as { items: Array<{ baleId: number }> }).items.map((item, index) => ({
      baleId: item.baleId,
      referenceNumber: index === 0 ? "REF-501" : "BC-502",
      priorityAllocation: null,
    })),
  }));
  page.post(REPRINT_URL, { priorityAllocation: null });
  page.get("/api/factory/label-design-colors", [
    {
      id: 1,
      slug: "purple",
      label: "Purple",
      colorHex: "#5B21B6",
      hasCustom: false,
      isDefault: true,
      lastModified: null,
    },
  ]);
}

describe("Reprint bale labels", () => {
  it("lists the bales in stock, records each reprint and asks for a label design", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = await openMain({ api: reprintApi });
    await page.user.click(within(screen.getByTestId("row-product-7")).getByRole("button", { name: "Print barcodes" }));
    const box = within(await screen.findByRole("dialog", { name: "Print Barcodes — Shirts" }));
    expect(await box.findByTestId("row-reprint-bale-501")).toHaveTextContent("REF-50145.340");
    expect(box.getByTestId("row-reprint-bale-502")).toHaveTextContent("BC-50244.038");
    expect(box.getByText(/bale\(s\) in stock/)).toHaveTextContent(
      "2 bale(s) in stock at Main. Click Print to generate labels for all of them."
    );
    const query = page.api.callsTo("GET", "/api/factory/bales")[0].query;
    expect(Object.fromEntries(query)).toEqual({ locationId: "11", productId: "7", status: "IN_STOCK" });

    await page.user.click(box.getByRole("button", { name: "Print 2 Label(s)" }));
    await waitFor(() => expect(page.sent("POST", REPRINT_URL)).toEqual([{ baleId: 501 }, { baleId: 502 }]));
    expect(page.sent("POST", PREFLIGHT_URL)).toEqual([{ items: [{ baleId: 501 }, { baleId: 502 }] }]);

    const designs = within(await screen.findByRole("dialog", { name: "Choose Label Design" }));
    await page.user.click(designs.getAllByTestId(/^button-inv-design-(?!cancel|none)/)[0]);
    expect(open).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Print popups blocked")).toBeInTheDocument();
  });

  it("stops before printing when the reprint cannot be recorded", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = await openMain({
      api: (api) => {
        reprintApi(api);
        api.post(REPRINT_URL, respond(500, { message: "down" }));
      },
    });
    await page.user.click(within(screen.getByTestId("row-product-7")).getByRole("button", { name: "Print barcodes" }));
    await page.user.click(await screen.findByRole("button", { name: "Print 2 Label(s)" }));
    expect(await screen.findByText("Reprint preparation failed")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Print Barcodes — Shirts" })).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it("sends the labels to the Zebra printer, or to the browser when it fails", async () => {
    vi.spyOn(zebra, "isZebraMode").mockReturnValue(true);
    const print = vi
      .spyOn(zebra, "printRawZpl")
      .mockResolvedValueOnce()
      .mockRejectedValue(new Error("Printer offline"));
    const prints = capturePrints();
    const page = await openMain({ api: reprintApi });
    const reprint = async () => {
      await page.user.click(
        within(screen.getByTestId("row-product-7")).getByRole("button", { name: "Print barcodes" })
      );
      await page.user.click(await screen.findByRole("button", { name: "Print 2 Label(s)" }));
    };
    await reprint();
    expect(await screen.findByText("2 label(s) sent to Zebra printer")).toBeInTheDocument();
    expect(print.mock.calls[0][0]).toContain("REF-501");
    await reprint();
    expect(await screen.findByText("Printer offline")).toBeInTheDocument();
    const designs = within(await screen.findByRole("dialog", { name: "Choose Label Design" }));
    await page.user.click(designs.getAllByTestId(/^button-inv-design-(?!cancel|none)/)[0]);
    await waitFor(() => expect(prints).toHaveLength(2));
    expect(prints[0]).toContain("BC-502");
  });

  it("says when no bale is in stock and closes when the list cannot load", async () => {
    let fail = false;
    const page = await openMain({
      api: (api) => api.get("/api/factory/bales", () => (fail ? respond(500, { message: "x" }) : [])),
    });
    const reprint = () =>
      page.user.click(within(screen.getByTestId("row-product-8")).getByRole("button", { name: "Print barcodes" }));
    await reprint();
    expect(await screen.findByText("No IN_STOCK bales found for this product at this location.")).toBeInTheDocument();
    expect(screen.getByTestId("button-reprint-confirm")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-reprint-cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fail = true;
    await reprint();
    expect(await screen.findByText("Failed to fetch bales")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });
});
