/**
 * Ground Scan and Daily Scan keep their lists, lookups and totals derived once
 * per server response. Typing a reference re-renders the page on every
 * keystroke; with a day of several thousand bales, re-sorting and re-summing
 * there made each character noticeably slow on factory tablets. These cases
 * pin that the derivation does not repeat while typing, and that rapid scans,
 * duplicate handling, counts and the complete Daily Scan export stay correct.
 */
import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import type ExcelJS from "exceljs";
import GroundScan from "@/pages/factory/GroundScan";
import DailyScan from "@/pages/factory/DailyScan";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "../../../../shared/universal-excel/appearanceSettings";
import { renderPage, respond } from "../../pageHarness";

const spies = vi.hoisted(() => ({ prioritize: 0, deriveGround: 0 }));

vi.mock("@/pages/factory/getDailyScanPriority", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/pages/factory/getDailyScanPriority")>();
  return {
    ...actual,
    deriveDailyScanView: (...args: Parameters<typeof actual.deriveDailyScanView>) => {
      spies.prioritize++;
      return actual.deriveDailyScanView(...args);
    },
  };
});

vi.mock("@/pages/factory/groundscan/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/pages/factory/groundscan/utils")>();
  return {
    ...actual,
    deriveGroundScanList: (...args: Parameters<typeof actual.deriveGroundScanList>) => {
      spies.deriveGround++;
      return actual.deriveGroundScanList(...args);
    },
  };
});

const files = vi.hoisted(() => ({ written: [] as Array<{ workbook: ExcelJS.Workbook; name: string }> }));
vi.mock("@/lib/excelHelper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/excelHelper")>()),
  writeFile: async (workbook: ExcelJS.Workbook, name: string) => {
    files.written.push({ workbook, name });
  },
}));

const DAY = "/api/factory/daily-bale-scans";
const ITEMS = "/api/factory/ground-scan-items";

function dayBale(i: number, scanned = false) {
  return {
    id: i,
    reference_number: `REF-${i}`,
    article_code: `ART-${i % 7}`,
    product_name: `Product ${i}`,
    weight_kg: i % 3 === 0 ? "40.125" : "50.5",
    status: i % 5 === 0 ? "sold" : "in_stock",
    is_in_loading_order: false,
    is_deleted: false,
    date_bale_produced: "2026-09-23",
    worker_name: "Ali",
    scan_id: scanned ? 10_000 + i : null,
    scanned_at: scanned ? "2026-09-23T09:15:00Z" : null,
  };
}

function groundItem(i: number) {
  return {
    id: i,
    location_id: null,
    reference_number: `BL-${i}`,
    article_code: "SHIRT-A",
    product_name: "Mixed shirts",
    weight_kg: "50.25",
    status: "IN_STOCK",
    is_in_loading_order: false,
    scanned_at: "2026-11-30T08:00:00Z",
    date_bale_produced: "2026-11-01",
    worker_name: "Mwila",
  };
}

function typeEachCharacter(input: HTMLElement, text: string) {
  let value = "";
  for (const ch of text) {
    value += ch;
    act(() => {
      fireEvent.change(input, { target: { value } });
    });
  }
}

beforeEach(() => {
  spies.prioritize = 0;
  spies.deriveGround = 0;
  files.written = [];
});

describe("Daily Scan keystroke work", () => {
  it("does not re-sort or re-total the day while a reference is typed", async () => {
    renderPage(<DailyScan />, {
      appMode: "factory",
      api: (fake) =>
        fake.get(
          DAY,
          Array.from({ length: 300 }, (_, i) => dayBale(i + 1, i % 2 === 0))
        ),
    });
    await screen.findByText("REF-2");
    const before = spies.prioritize;
    typeEachCharacter(screen.getByTestId("input-daily-scan-ref"), "REF-12345");
    expect(spies.prioritize).toBe(before);
    expect(screen.getByTestId("text-daily-scan-summary")).toHaveTextContent("150/300 verified");
  });

  it("records rapid scans, refuses a repeat and updates counts and weights", async () => {
    let nextId = 900;
    const page = renderPage(<DailyScan />, {
      appMode: "factory",
      api: (fake) => {
        fake.get(DAY, [dayBale(1), dayBale(2), dayBale(3)]);
        fake.post(DAY, ({ body }) => {
          const ref = (body as { referenceNumber: string }).referenceNumber;
          return respond(201, { id: nextId++, reference_number: ref, scanned_at: "2026-09-23T10:00:00Z" });
        });
      },
    });
    await screen.findByText("REF-1");
    const input = screen.getByTestId("input-daily-scan-ref");
    for (const ref of ["ref-1", "REF-3"]) {
      fireEvent.change(input, { target: { value: ref } });
      fireEvent.keyDown(input, { key: "Enter" });
      await waitFor(() => expect(input).not.toBeDisabled());
    }
    await waitFor(() => expect(screen.getByTestId("text-daily-scan-summary")).toHaveTextContent("2/3 verified"));
    // 50.5 + 40.125 of 50.5 + 50.5 + 40.125
    expect(screen.getByTestId("text-daily-scan-summary")).toHaveTextContent("90.63/141.13 kg");

    fireEvent.change(input, { target: { value: "REF-1" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(await screen.findByText("Already scanned today")).toBeInTheDocument();
    expect(page.sent("POST", DAY)).toHaveLength(2);
    expect(screen.getByText(/Unverified — 1 bale remaining/)).toBeInTheDocument();
  });

  it("exports every bale and the exact total while scanned rows stay collapsed", async () => {
    const rows = Array.from({ length: 1200 }, (_, i) => dayBale(i + 1, i % 3 === 0));
    const page = renderPage(<DailyScan />, {
      appMode: "factory",
      api: (fake) => {
        fake.get(DAY, rows);
        fake.get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Factory",
        });
      },
    });
    await screen.findByText("REF-2");
    // The scanned section is collapsed: its 400 rows are not in the document.
    expect(screen.queryAllByTestId(/^row-scanned-bale-/)).toHaveLength(0);

    await page.user.click(screen.getByTestId("button-daily-scan-export"));
    await waitFor(() => expect(files.written).toHaveLength(1), { timeout: 10_000 });
    const sheet = files.written[0].workbook.worksheets[0];
    const refs: string[] = [];
    let footer = 0;
    sheet.eachRow((row, n) => {
      const ref = row.getCell(2).value;
      if (typeof ref === "string" && ref.startsWith("REF-")) refs.push(ref);
      if (ref === "TOTAL") footer = n;
    });
    expect(refs).toHaveLength(1200);
    expect(new Set(refs).size).toBe(1200);
    const expectedKg = rows.reduce((s, b) => s + parseFloat(b.weight_kg), 0);
    expect(sheet.getRow(footer).getCell(5).value).toBe(expectedKg);
    expect(sheet.getRow(footer).getCell(8).value).toBe("400/1200 scanned");
  });
});

describe("Ground Scan keystroke work", () => {
  it("does not re-derive the list or total weight while a reference is typed", async () => {
    renderPage(<GroundScan />, {
      appMode: "factory",
      api: (fake) => {
        fake.get("/api/factory/stock-entry/in-stock-locations", []);
        fake.get(
          ITEMS,
          Array.from({ length: 300 }, (_, i) => groundItem(i + 1))
        );
      },
    });
    await screen.findByTestId("row-ground-scan-BL-1");
    const before = spies.deriveGround;
    typeEachCharacter(screen.getByTestId("input-ground-scan"), "BL-99999");
    expect(spies.deriveGround).toBe(before);
    expect(screen.getByTestId("text-ground-scan-count")).toHaveTextContent("300 bales scanned");
    expect(screen.getByTestId("text-ground-scan-weight")).toHaveTextContent("15,075 kg total weight");
  });

  it("refuses a duplicate in a differently-cased reference and removes the right row", async () => {
    const page = renderPage(<GroundScan />, {
      appMode: "factory",
      api: (fake) => {
        fake.get("/api/factory/stock-entry/in-stock-locations", []);
        fake.get(ITEMS, [groundItem(1), groundItem(2), groundItem(3)]);
        fake.delete(`${ITEMS}/:id`, respond(204));
      },
    });
    await screen.findByTestId("row-ground-scan-BL-2");
    await page.user.type(screen.getByTestId("input-ground-scan"), " bl-2 {Enter}");
    expect(await screen.findByTestId("text-ground-scan-error")).toHaveTextContent(
      "This bale has already been scanned: BL-2"
    );
    expect(page.api.callsTo("GET", /\/api\/lookup\/reference/)).toEqual([]);

    await page.user.click(screen.getByRole("button", { name: "Remove scan BL-3" }));
    await waitFor(() => expect(page.api.callsTo("DELETE", `${ITEMS}/3`)).toHaveLength(1));
  });
});
