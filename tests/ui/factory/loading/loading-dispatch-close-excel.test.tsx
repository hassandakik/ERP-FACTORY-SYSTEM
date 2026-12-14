import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { respond } from "../../pageHarness";
import { closePreview, TRIP_URL } from "./loadingDispatchFixtures";
import { openTrip7 } from "./loadingDispatchPage";

const manifestUrl = `${TRIP_URL}/reports/manifest`;

function frozenManifest(revision = 2) {
  return {
    source: "CLOSURE",
    loading: { orderId: 42, customerName: "DO NOT INCLUDE CUSTOMER" },
    trip: { id: "7", status: "CLOSED" },
    closure: { id: "91", revision },
    manifestAvailable: true,
    comparison: { summary: { verifiedBales: 2, verifiedWeightKg: 100.125 } },
    scans: [
      {
        dispatchId: "7",
        baleId: 101,
        baleReference: "000123",
        productName: "Mixed shirts",
        weightKg: 50.5,
        cost: 83,
        sellingPrice: 99,
        destination: "Private address",
      },
      {
        dispatchId: "7",
        baleId: 102,
        baleReference: "=000124",
        productName: " =1+1",
        weightKg: 49.625,
        cost: 61,
        sellingPrice: 79,
        scannedBy: "Private operator",
      },
    ],
    audit: [{ details: { note: "Private audit details", price: 222 } }],
  };
}

async function confirmEnd(page: ReturnType<typeof openTrip7>) {
  await page.user.click(await screen.findByTestId("button-end-dispatch"));
  const dialog = within(await screen.findByRole("dialog", { name: "End Dispatch" }));
  await page.user.click(await dialog.findByTestId("checkbox-confirm-end-dispatch"));
  await page.user.click(dialog.getByTestId("button-confirm-end-dispatch"));
}

function trackDownload() {
  const receive = vi.fn<(blob: Blob) => string>().mockReturnValue("blob:dispatch-test");
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = receive;
      static revokeObjectURL = vi.fn();
    }
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  return { receive, click };
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Dispatch close: no-cost Excel prompt", () => {
  it("offers a download only after closing, then downloads the exact signed manifest without private fields", async () => {
    const download = trackDownload();
    const page = openTrip7({
      role: "Normal User",
      permissions: { exp_excel: true },
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, closePreview());
        api.post(`${TRIP_URL}/close`, { status: "CLOSED", closureId: "91", revision: 2 });
        api.get(manifestUrl, frozenManifest());
      },
    });
    expect(screen.queryByRole("dialog", { name: "Download dispatch Excel?" })).toBeNull();
    await confirmEnd(page);
    const dialog = within(await screen.findByRole("dialog", { name: "Download dispatch Excel?" }));
    expect(page.api.callsTo("GET", manifestUrl)).toHaveLength(0);
    expect(download.receive).not.toHaveBeenCalled();

    await page.user.click(dialog.getByRole("button", { name: "Download Excel" }));
    await waitFor(() => expect(download.receive).toHaveBeenCalledTimes(1));
    expect(page.api.callsTo("GET", manifestUrl).map(({ query }) => query.get("closureId"))).toEqual(["91"]);
    expect(page.writes()).toEqual([
      { method: "POST", path: `${TRIP_URL}/close`, body: { confirm: true, fingerprint: "fp-close-1" } },
    ]);
    expect(download.click).toHaveBeenCalledOnce();
    expect((download.click.mock.instances[0] as HTMLAnchorElement).getAttribute("download")).toMatch(/\.xlsx$/);

    const bytes = await readBlob(download.receive.mock.calls[0][0]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Dispatch"]);
    const sheet = workbook.worksheets[0];
    expect(sheet.columnCount).toBe(4);
    expect(sheet.getRow(5).values).toEqual([undefined, "Barcode", "Item Name", "Qty", "KG"]);
    expect(sheet.getRow(6).values).toEqual([undefined, "000123", "Mixed shirts", 1, 50.5]);
    expect(sheet.getRow(7).values).toEqual([undefined, "'=000124", "' =1+1", 1, 49.625]);
    expect(sheet.getCell("A7").type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getCell("B7").type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getRow(8).values).toEqual([undefined, undefined, "TOTAL", 2, 100.125]);
    expect(JSON.stringify(sheet.getSheetValues())).not.toMatch(/private|customer|cost|price/i);
  });

  it("does not fetch anything if skipped", async () => {
    const download = trackDownload();
    const page = openTrip7({
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, closePreview());
        api.post(`${TRIP_URL}/close`, { status: "CLOSED", closureId: "91", revision: 2 });
      },
    });
    await confirmEnd(page);
    const dialog = within(await screen.findByRole("dialog", { name: "Download dispatch Excel?" }));
    await page.user.click(dialog.getByRole("button", { name: "Skip" }));
    expect(page.api.callsTo("GET", manifestUrl)).toHaveLength(0);
    expect(download.receive).not.toHaveBeenCalled();
  });

  it("does not offer Excel to an otherwise eligible operator when closing fails", async () => {
    const page = openTrip7({
      role: "Normal User",
      permissions: { exp_excel: true },
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, closePreview());
        api.post(`${TRIP_URL}/close`, respond(409, { message: "Scans changed since preview" }));
      },
    });
    await confirmEnd(page);
    expect(await screen.findByText(/Scans changed since preview/)).not.toBeNull();
    expect(screen.queryByRole("dialog", { name: "Download dispatch Excel?" })).toBeNull();
    expect(page.api.callsTo("GET", manifestUrl)).toHaveLength(0);
  });

  it("does not offer Excel to an operator denied export permission", async () => {
    const page = openTrip7({
      role: "Normal User",
      permissions: { exp_excel: false },
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, closePreview());
        api.post(`${TRIP_URL}/close`, { status: "CLOSED", closureId: "91", revision: 2 });
      },
    });
    await confirmEnd(page);
    expect(await screen.findByText(/Closure #2 saved/)).not.toBeNull();
    expect(screen.queryByRole("dialog", { name: "Download dispatch Excel?" })).toBeNull();
    expect(page.api.callsTo("GET", manifestUrl)).toHaveLength(0);
  });

  it.each([
    ["different closure revision", frozenManifest(1), "The exact closed dispatch manifest is unavailable."],
    [
      "partial manifest",
      { ...frozenManifest(), scans: frozenManifest().scans.slice(0, 1) },
      "The saved manifest does not match the closure totals.",
    ],
  ])("does not download a %s", async (_case, manifest, message) => {
    const download = trackDownload();
    const page = openTrip7({
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, closePreview());
        api.post(`${TRIP_URL}/close`, { status: "CLOSED", closureId: "91", revision: 2 });
        api.get(manifestUrl, manifest);
      },
    });
    await confirmEnd(page);
    const dialog = within(await screen.findByRole("dialog", { name: "Download dispatch Excel?" }));
    await page.user.click(dialog.getByRole("button", { name: "Download Excel" }));
    expect((await dialog.findByRole("alert")).textContent).toContain(message);
    expect(download.receive).not.toHaveBeenCalled();
  });
});
