/**
 * Factory invoice detail bilingual export menu: each English / Arabic document
 * is fetched from its own URL and handed to the file writer under its own name.
 */
import { screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { serveFile } from "./factoryTestKit";
import { openDetail } from "./invoiceDetailPage";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const PDF = "application/pdf";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

describe("Factory invoice detail bilingual exports", () => {
  it.each([
    ["Export Excel (English)", "export-excel?lang=en", "PK\u0003\u0004", XLSX, /^invoice-77-en_.*\.xlsx$/],
    ["Export Excel (فاتورة عربية)", "export-excel?lang=ar", "PK\u0003\u0004", XLSX, /^invoice-77-ar_.*\.xlsx$/],
    [
      "Export Excel (English Loading List)",
      "pending-export?lang=en",
      "PK\u0003\u0004",
      XLSX,
      /^loading-list-77-en_.*\.xlsx$/,
    ],
    [
      "Export Excel (قائمة تحميل عربية)",
      "pending-export?lang=ar",
      "PK\u0003\u0004",
      XLSX,
      /^loading-list-77-ar_.*\.xlsx$/,
    ],
    ["Export PDF (English)", "export-pdf?lang=en", "%PDF-1.7", PDF, /^invoice-77-en_.*\.pdf$/],
    [
      "Export PDF (English — No Charges)",
      "export-pdf?lang=en&noCharges=1",
      "%PDF-1.7",
      PDF,
      /^invoice-77-en-no-charges_.*\.pdf$/,
    ],
    [
      "Export PDF (عربي — بدون رسوم)",
      "export-pdf?lang=ar&noCharges=1",
      "%PDF-1.7",
      PDF,
      /^invoice-77-ar-no-charges_.*\.pdf$/,
    ],
  ])("%s downloads %s", async (label, path, bytes, type, fileName) => {
    const page = openDetail();
    serveFile(page.api, `/api/factory/customer-orders/77/${path}`, `${bytes} ${label}`, type);
    await screen.findByTestId("button-bilingual-document-actions");
    await page.user.click(screen.getByTestId("button-bilingual-document-actions"));
    await page.user.click(await screen.findByRole("menuitem", { name: label }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = downloads.downloadBlob.mock.calls[0];
    expect(name).toMatch(fileName);
    expect(await (blob as Blob).text()).toBe(`${bytes} ${label}`);
    expect(page.writes()).toEqual([]);
  });
});
