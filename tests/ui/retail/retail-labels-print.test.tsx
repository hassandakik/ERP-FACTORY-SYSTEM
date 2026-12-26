/**
 * The barcode label print dialog on its own: batches of more than 500 labels,
 * supplier-receipt quantities, retries when the browser blocks printing, and
 * the refusals when the server or the barcode images let the job down.
 */
import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadBarcodeSvg,
  RETAIL_LABEL_LAYOUTS,
  RetailLabelPrintDialog,
  RetailLabelSheet,
  type RetailLabelRequestItem,
} from "@/pages/retail/retailLabels";
import { readPreference, writePreference } from "@/pages/retail/retailLabelsParts";
import { installFakeApi, respond } from "../fakeApi";
import { renderPage, type RenderPageOptions } from "../pageHarness";
import { installPrintStubs, serverLabel } from "./retail-labels-fixtures";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const BLACK_M: RetailLabelRequestItem = {
  variantId: 101,
  title: "Zara · Jackets · Black · M",
  barcode: "200000000101",
  stockQuantity: 5,
  receivedQuantity: 300,
};
const BLACK_L: RetailLabelRequestItem = {
  variantId: 102,
  title: "Zara · Jackets · Black · L",
  barcode: "200000000102",
  stockQuantity: 0,
  receivedQuantity: 250,
};

function echoLabels(body: unknown) {
  return {
    labels: (body as { items: Array<{ variantId: number; copies: number }> }).items.map((item) =>
      serverLabel(item.variantId, item.copies)
    ),
  };
}

function openDialog(
  items: RetailLabelRequestItem[],
  purpose?: "standard" | "supplier-receipt",
  api?: RenderPageOptions["api"]
) {
  const onOpenChange = vi.fn();
  const page = renderPage(<RetailLabelPrintDialog open items={items} purpose={purpose} onOpenChange={onOpenChange} />, {
    api: (fake) => {
      fake.post("/api/retail/labels", ({ body }) => echoLabels(body));
      api?.(fake);
    },
  });
  return { page, onOpenChange, dialog: within(screen.getByTestId("retail-label-dialog")) };
}

describe("Retail label print dialog", () => {
  it("prints more than 500 copies in batches of 500 and closes after the last batch", async () => {
    const printer = installPrintStubs();
    const { page, dialog, onOpenChange } = openDialog([BLACK_M, BLACK_L]);
    const [copiesM] = dialog.getAllByRole("textbox", { name: "Copies" });
    await page.user.clear(copiesM);
    await page.user.type(copiesM, "520");
    expect(dialog.getByText("521 labels remaining · 500 in the next batch.")).toBeTruthy();
    await page.user.click(dialog.getByRole("button", { name: "Print labels (500)" }));
    await waitFor(() => expect(printer.print).toHaveBeenCalledTimes(1));
    expect(printer.sheets[0]).toHaveLength(500);
    printer.afterPrint();
    expect(await dialog.findByRole("button", { name: "Print labels (21)" })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
    await page.user.click(dialog.getByRole("button", { name: "Print labels (21)" }));
    await waitFor(() => expect(printer.print).toHaveBeenCalledTimes(2));
    printer.afterPrint();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(page.sent("POST", "/api/retail/labels")).toEqual([
      { layout: "thermal-58x40", includeBarcodeSvg: true, items: [{ variantId: 101, copies: 500 }] },
      {
        layout: "thermal-58x40",
        includeBarcodeSvg: true,
        items: [
          { variantId: 101, copies: 20 },
          { variantId: 102, copies: 1 },
        ],
      },
    ]);
  });

  it("offers Print now when the browser blocks the automatic print dialog", async () => {
    const printer = installPrintStubs({ printThrows: true });
    const { page, dialog } = openDialog([BLACK_M]);
    await page.user.click(dialog.getByRole("button", { name: "Print labels (1)" }));
    expect(await dialog.findByText("Automatic printing could not open. Click Print now.")).toBeTruthy();
    expect(dialog.getByText("Labels ready. If the print dialog did not open, click Print now.")).toBeTruthy();
    await page.user.click(dialog.getByRole("button", { name: "Print now" }));
    expect(printer.print).toHaveBeenCalledTimes(2);
    expect(printer.sheets[1].map((label) => label.digits)).toEqual(["200000000101"]);
    expect(page.api.callsTo("POST", "/api/retail/labels")).toHaveLength(1);
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(document.getElementById("retail-label-print-root")).toBeNull();
  });

  it("does not print when a barcode image cannot load", async () => {
    const printer = installPrintStubs({ decodeFails: true });
    const { page, dialog } = openDialog([BLACK_M]);
    await page.user.click(dialog.getByRole("button", { name: "Print labels (1)" }));
    expect(await dialog.findByText("A barcode image could not load. Please prepare the labels again.")).toBeTruthy();
    expect(printer.print).not.toHaveBeenCalled();
  });

  it.each([
    ["an incomplete job", { labels: [serverLabel(101, 2)] }, "The server returned an incomplete barcode print job"],
    [
      "a label without a barcode image",
      { labels: [serverLabel(101, 1, { barcodeSvg: "" })] },
      "Barcode image missing for 200000000101",
    ],
    ["an error", respond(500, { message: "Printer service down" }), /Printer service down/],
  ])("refuses %s from the server", async (_case, reply, message) => {
    const printer = installPrintStubs();
    const { page, dialog } = openDialog([BLACK_M], "standard", (api) => api.post("/api/retail/labels", reply));
    await page.user.click(dialog.getByRole("button", { name: "Print labels (1)" }));
    expect(await screen.findByText("Could not print labels")).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(printer.print).not.toHaveBeenCalled();
  });

  it("prints a supplier receipt's received quantities in batches and lets the user skip variants", async () => {
    const printer = installPrintStubs();
    const { page, dialog, onOpenChange } = openDialog([BLACK_M, BLACK_L], "supplier-receipt");
    expect(dialog.getByText("Print received stock labels")).toBeTruthy();
    expect(dialog.getByText("550 received-unit labels remaining")).toBeTruthy();
    expect(dialog.getByText("Received: 300 · Unprepared: 300")).toBeTruthy();
    await page.user.click(dialog.getByRole("checkbox", { name: "Include Zara · Jackets · Black · M" }));
    expect(dialog.getByRole("button", { name: "Print next batch (250)" })).toBeTruthy();
    await page.user.click(dialog.getByRole("button", { name: "Clear selection" }));
    expect((dialog.getByRole("button", { name: "Select labels" }) as HTMLButtonElement).disabled).toBe(true);
    await page.user.click(dialog.getByRole("button", { name: "Select all remaining" }));
    await page.user.click(dialog.getByRole("button", { name: "Print next batch (500)" }));
    await waitFor(() => expect(printer.print).toHaveBeenCalledTimes(1));
    printer.afterPrint();
    expect(await dialog.findByText("50 received-unit labels remaining")).toBeTruthy();
    expect(dialog.getByText("Received: 300 · Unprepared: 0")).toBeTruthy();
    expect(
      (dialog.getByRole("checkbox", { name: "Include Zara · Jackets · Black · M" }) as HTMLButtonElement).disabled
    ).toBe(true);
    await page.user.click(dialog.getByRole("button", { name: "Print next batch (50)" }));
    await waitFor(() => expect(printer.print).toHaveBeenCalledTimes(2));
    printer.afterPrint();
    expect(await dialog.findByText("All receipt label batches prepared")).toBeTruthy();
    expect(page.sent("POST", "/api/retail/labels")).toEqual([
      {
        layout: "thermal-58x40",
        includeBarcodeSvg: true,
        items: [
          { variantId: 101, copies: 300 },
          { variantId: 102, copies: 200 },
        ],
      },
      { layout: "thermal-58x40", includeBarcodeSvg: true, items: [{ variantId: 102, copies: 50 }] },
    ]);
    await page.user.click(dialog.getByRole("button", { name: "Done / skip printing" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("Retail label sheet helpers", () => {
  it("lays A4 labels out 24 to a page", () => {
    render(
      <RetailLabelSheet
        layout="a4-24"
        svgs={{ "200000000101": "data:image/svg+xml,x" }}
        labels={[serverLabel(101, 25, { category: "  " })]}
      />
    );
    const pages = document.querySelectorAll(".rl-a4-page");
    expect(Array.from(pages).map((sheet) => sheet.querySelectorAll('[data-testid="retail-label"]').length)).toEqual([
      24, 1,
    ]);
    expect(document.querySelector(".rl-category")).toBeNull();
  });

  it("rejects a barcode reply that is not an SVG", async () => {
    const api = installFakeApi();
    api.get("/api/barcode/:code", respond(404, "nope"));
    await expect(loadBarcodeSvg("BAD")).rejects.toThrow("Could not render barcode BAD");
    expect(api.callsTo("GET", "/api/barcode/:code")).toHaveLength(1);
  });

  it("keeps preferences in local storage and falls back when storage fails", () => {
    writePreference("retail-label-test", "a4-24");
    expect(readPreference("retail-label-test", "x")).toBe("a4-24");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(() => writePreference("retail-label-test", "y")).not.toThrow();
    expect(readPreference("retail-label-test", "fallback")).toBe("fallback");
  });
});

describe("Retail label layouts", () => {
  it("names each paper size and says which printer it is for", () => {
    expect(RETAIL_LABEL_LAYOUTS.map(({ id, title, hint }) => [id, title, hint])).toEqual([
      ["thermal-50x30", "Thermal 50 × 30 mm", "Clothing tag roll, one label per tag"],
      ["thermal-58x40", "Thermal 58 × 40 mm", "Larger roll labels"],
      ["a4-24", "A4 sheet · 24 labels (70 × 37 mm)", "Office printer label sheets"],
    ]);
  });
});
