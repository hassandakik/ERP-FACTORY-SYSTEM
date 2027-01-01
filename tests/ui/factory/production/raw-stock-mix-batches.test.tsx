/**
 * Raw Production mix batch list: totals, the 15-row preview, deleting a
 * batch, the daily category report sent to WhatsApp (only html2canvas is
 * mocked) and the cost-analysis Excel workbook (only the file save mocked).
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { readFromBuffer } from "@/lib/excelHelper";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { MIX_BATCHES, PRINT_ROWS, mixBatch, openRawStock } from "./rawStockFixtures";

const mocks = vi.hoisted(() => ({ downloadBlob: vi.fn(), html2canvas: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));
vi.mock("html2canvas", () => ({ default: mocks.html2canvas }));
beforeEach(() => {
  mocks.downloadBlob.mockReset();
  mocks.html2canvas.mockReset().mockResolvedValue({ toDataURL: () => "data:image/png;base64,QUJD" });
});

const PLAN = { allocations20t: { "cat:10": 12000, "cat:uncategorized": 4000 }, revision: 3, locked: true };

function openWithReport(plan: object = PLAN) {
  return openRawStock({
    api: (api) => {
      api.get("/api/factory/mix-batches-by-date", ({ query }) =>
        query.get("date") === "2026-12-01" ? PRINT_ROWS : []
      );
      api.get("/api/factory/raw-stock/fixed-production-planner", plan);
      api.post("/api/factory/send-mix-batch-image-whatsapp", { ok: true });
    },
  });
}

async function pickReportDate(date: string) {
  const input = await screen.findByLabelText("Report date");
  fireEvent.change(input, { target: { value: date } });
}

const reportRows = () =>
  within(screen.getByTestId("mix-batch-category-whatsapp-image"))
    .getAllByRole("row", { hidden: true })
    .map((row) => Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent));

describe("Mix batch list", () => {
  it("totals the listed batches and shows each recorded cost per kg", async () => {
    openRawStock();
    expect(await screen.findByTestId("text-mix-summary-total")).toHaveTextContent("3,500");
    // (1,800 + 1,200 + 450) / 3,500 kg
    expect(screen.getByTestId("text-mix-summary-cost")).toHaveTextContent("$0.9857/kg");
    expect(screen.getByText("3 batches · Used: 2,500 · Remaining: 1,000")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-mix-batch-22")).getAllByRole("cell")[4]).toHaveTextContent("$1.2000/kg");
  });

  it("counts a single batch in the singular and opens it from its code or name", async () => {
    const page = openRawStock({ mixBatches: [MIX_BATCHES[0]] });
    const row = await screen.findByTestId(`row-mix-batch-${MIX_BATCHES[0].id}`);
    expect(screen.getByText(/^1 batch · Used:/)).toBeInTheDocument();
    await page.user.click(within(row).getByTestId(`link-mix-batch-detail-${MIX_BATCHES[0].id}`));
    // The dialog is re-rendered once its batch sources load: query it afresh.
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Closing refreshes the list, so read the row again.
    const refreshed = await screen.findByTestId(`row-mix-batch-${MIX_BATCHES[0].id}`);
    await page.user.click(within(refreshed).getAllByRole("cell")[1]);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
  });

  it("previews 15 batches and reveals the rest on request", async () => {
    const many = Array.from({ length: 17 }, (_, i) =>
      mixBatch({ id: 100 + i, batchCode: `MB-${100 + i}`, totalWeightKg: "100", totalCost: "90" })
    );
    const page = openRawStock({ mixBatches: many });
    const toggle = await screen.findByTestId("button-toggle-show-all-batches");
    expect(toggle).toHaveTextContent("Show all 17 batches (2 hidden)");
    expect(screen.queryByTestId("row-mix-batch-116")).toBeNull();
    await page.user.click(toggle);
    expect(screen.getByTestId("row-mix-batch-116")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-toggle-show-all-batches-mobile"));
    expect(toggle).toHaveTextContent("Show all 17 batches (2 hidden)");
  });

  it("says when the column filters leave no batch", async () => {
    const page = openRawStock();
    await screen.findByTestId("row-mix-batch-22");
    const [button] = screen.getAllByTestId(/^factory-mix-batches-desktop-/);
    await page.user.click(button);
    const filter = within(await screen.findByRole("dialog", { name: /column filter/ }));
    await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
    await page.user.click(filter.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No batches match the column filters.")).toBeInTheDocument();
  });

  it("deletes a batch", async () => {
    const page = openRawStock({ api: (api) => api.delete("/api/factory/mix-batches/:id", { ok: true }) });
    await page.user.click(await screen.findByTestId("button-delete-mix-batch-22"));
    expect(screen.getByTestId("button-delete-mix-batch-22")).toHaveAccessibleName("Delete MB-2026-022");
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/mix-batches/22", body: undefined }])
    );
    expect(await screen.findByText("Mix batch deleted.")).toBeInTheDocument();
  });

  it("explains why a batch could not be deleted", async () => {
    const page = openRawStock({
      api: (api) => api.delete("/api/factory/mix-batches/:id", respond(409, { message: "Batch has pressed bales" })),
    });
    await page.user.click(await screen.findByTestId("button-delete-mix-batch-mobile-21"));
    expect(await screen.findByText("Batch has pressed bales")).toBeInTheDocument();
  });
});

describe("Daily mix batch WhatsApp report", () => {
  it("loads the chosen date and compares each category with the saved plan", async () => {
    const page = openWithReport();
    await pickReportDate("2026-12-01");
    await waitFor(() => expect(reportRows()).toHaveLength(4));
    expect(page.api.callsTo("GET", "/api/factory/mix-batches-by-date").at(-1)?.query.get("date")).toBe("2026-12-01");
    const report = screen.getByTestId("mix-batch-category-whatsapp-image");
    expect(report).toHaveTextContent("2,000 kg");
    expect(report).toHaveTextContent("$1,800.00");
    // 2 t of mix selects the 15 t tier: targets are 15/20 of the saved 20 t plan.
    expect(reportRows().slice(1)).toEqual([
      ["Cyprus", "1,500", "$0.8500", "$1,275.00", "9,000", "-7,500"],
      ["Uncategorized", "500", "$1.0500", "$525.00", "3,000", "-2,500"],
      ["TOTAL", "2,000", "$0.9000", "$1,800.00", "12,000", "-10,000"],
    ]);
  });

  it("sends the captured report image for the chosen date", async () => {
    const page = openWithReport();
    await pickReportDate("2026-12-01");
    const send = screen.getByTestId("button-send-mix-batch-whatsapp");
    await waitFor(() => expect(send).toBeEnabled());
    await page.user.click(send);
    await waitFor(() =>
      expect(page.sent("POST", "/api/factory/send-mix-batch-image-whatsapp")).toEqual([
        { imageBase64: "data:image/png;base64,QUJD", date: "2026-12-01", fileName: "MixBatch_2026-12-01.png" },
      ])
    );
    expect(mocks.html2canvas).toHaveBeenCalledWith(screen.getByTestId("mix-batch-category-whatsapp-image"), {
      backgroundColor: "#111827",
      scale: 2,
    });
    expect(await screen.findByText("Mix batch details sent to WhatsApp group.")).toBeInTheDocument();
  });

  it("reports a failed send", async () => {
    const page = openWithReport();
    page.api.post("/api/factory/send-mix-batch-image-whatsapp", respond(502, { message: "WhatsApp gateway offline" }));
    await pickReportDate("2026-12-01");
    const send = screen.getByTestId("button-send-mix-batch-whatsapp");
    await waitFor(() => expect(send).toBeEnabled());
    await page.user.click(send);
    expect(await screen.findByText("WhatsApp gateway offline")).toBeInTheDocument();
  });

  it("cannot send before a production plan is saved", async () => {
    openWithReport({ allocations20t: {}, revision: 0, locked: false });
    await pickReportDate("2026-12-01");
    await waitFor(() => expect(reportRows().length).toBeGreaterThan(1));
    expect(screen.getByTestId("button-send-mix-batch-whatsapp")).toBeDisabled();
    expect(screen.getByTestId("mix-batch-category-whatsapp-image")).toHaveTextContent(
      "No saved production plan is available."
    );
  });
});

describe("Mix cost Excel export", () => {
  const SOURCES = [
    {
      id: 1,
      mixBatchId: 21,
      supplierId: 1,
      supplierName: "Atlas Rags",
      categoryName: "Cyprus",
      containerNumber: "MSKU1",
      sourceBatchId: null,
      weightKg: "1500",
      totalCost: "1275",
      costPerKg: "0.85",
    },
    {
      id: 2,
      mixBatchId: 21,
      supplierId: 3,
      supplierName: "Local Sweep",
      categoryName: null,
      containerNumber: null,
      sourceBatchId: null,
      weightKg: "500",
      totalCost: "525",
      costPerKg: "1.05",
    },
  ];

  async function exportWorkbook(period: "month" | "all-time") {
    const page = openRawStock({ api: (api) => api.get("/api/factory/mix-batches/cost-sources", SOURCES) });
    await screen.findByTestId("row-mix-batch-21");
    if (period === "all-time") {
      await choose(page, "Excel cost report period", "All Time");
      expect(screen.queryByLabelText("Excel dashboard month")).toBeNull();
    } else {
      fireEvent.change(screen.getByLabelText("Excel dashboard month"), { target: { value: "2026-12" } });
    }
    await page.user.click(screen.getByTestId("button-export-mix-batch-cost-excel"));
    await waitFor(() => expect(mocks.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = mocks.downloadBlob.mock.calls[0] as [Blob, string];
    return { name, book: await readFromBuffer(await blob.arrayBuffer()) };
  }

  const values = (sheet: { eachRow: (cb: (row: { values: unknown }) => void) => void }) => {
    const rows: unknown[][] = [];
    sheet.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    return rows;
  };
  const result = (cell: unknown) => (cell && typeof cell === "object" && "result" in cell ? cell.result : cell);

  it("writes the month's batches, daily supplier costs and totals", async () => {
    const { name, book } = await exportWorkbook("month");
    expect(name).toBe("Raw_Materials_Cost_Analysis_2026-12.xlsx");
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual([
      "Dashboard",
      "Daily Supplier Costs",
      "Daily Totals",
      "Monthly Average",
      "Source Details",
      "Mix Batch Details",
    ]);
    const details = values(
      defined(book.getWorksheet("Mix Batch Details"), "book.getWorksheet('Mix Batch Details')")
    ).filter((row) => /^MB-/.test(String(row[2])));
    // Carried-forward remainders are not original production.
    expect(details.map((row) => [row[2], row[3], row[4], row[5], result(row[6]), row[7], row[8] ?? ""])).toEqual([
      ["MB-2026-022", "", 1000, 1200, 1.2, "COMPLETED", ""],
      ["MB-2026-021", "Morning blend", 2000, 1800, 0.9, "ACTIVE", ""],
    ]);
    const suppliers = values(
      defined(book.getWorksheet("Daily Supplier Costs"), "....getWorksheet('Daily Supplier Costs')")
    ).filter((row) => ["Atlas Rags", "Local Sweep", "DAILY TOTAL"].includes(String(row[1])));
    // 2 Dec has a batch without saved sources; 1 Dec splits into its two suppliers.
    expect(suppliers.map((row) => [row[1], row[2]])).toEqual([
      ["DAILY TOTAL", ""],
      ["Atlas Rags", "Cyprus"],
      ["Local Sweep", "Uncategorized"],
      ["DAILY TOTAL", ""],
    ]);
    const monthly = defined(
      values(defined(book.getWorksheet("Monthly Average"), "book.getWorksheet('Monthly Average')")).find(
        (row) => row[0] === "2026-12"
      ),
      "...).find((row) => row[0] === '2026-12')"
    );
    expect(monthly.slice(1, 5).map(result)).toEqual([2, 3000, 3000, 1]);
    expect(await screen.findByText(/Supplier-by-day costs, daily totals/)).toBeInTheDocument();
  });

  it("names an all-time workbook accordingly", async () => {
    const { name, book } = await exportWorkbook("all-time");
    expect(name).toBe("Raw_Materials_Cost_Analysis_All_Time.xlsx");
    expect(String(defined(book.getWorksheet("Dashboard"), "book.getWorksheet('Dashboard')").getCell("A9").value)).toBe(
      "DAILY COST BREAKDOWN  ·  ALL TIME"
    );
  });

  it("explains an export that fails without an error message", async () => {
    const page = openRawStock({
      api: (api) =>
        api.get("/api/factory/mix-batches/cost-sources", () => {
          throw "offline";
        }),
    });
    await screen.findByTestId("row-mix-batch-21");
    await page.user.click(screen.getByTestId("button-export-mix-batch-cost-excel"));
    expect(await screen.findByText("Could not generate the Excel workbook.")).toBeInTheDocument();
    expect(mocks.downloadBlob).not.toHaveBeenCalled();
  });

  it("reports a failed cost-source load without downloading", async () => {
    const page = openRawStock({ api: (api) => api.get("/api/factory/mix-batches/cost-sources", respond(500, {})) });
    await screen.findByTestId("row-mix-batch-21");
    await page.user.click(screen.getByTestId("button-export-mix-batch-cost-excel"));
    expect(await screen.findByText("Could not load historical supplier costs. Please try again.")).toBeInTheDocument();
    expect(mocks.downloadBlob).not.toHaveBeenCalled();
    expect(MIX_BATCHES).toHaveLength(3);
  });
});
