import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildUniversalExcelWorkbook, type UniversalExcelWorkbookSpec } from "../../shared/universal-excel/engine";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/universalExcelExport", () => ({ downloadUniversalExcelWorkbook: download }));
vi.mock("@/erp-core", async () => import("@/erp-core/erpReportExports"));

import { exportDaybookDetail, exportDaybookSummary } from "../../client/src/pages/daybook/exportDaybook";
import type { Voucher } from "../../client/src/pages/daybook/types";

const voucher: Voucher = {
  id: 1,
  voucherNumber: "001278",
  voucherType: "Journal",
  voucherDate: "2026-11-25",
  description: "Test",
  totalAmount: "1250.25",
  optional: false,
  createdAt: "2026-11-25",
};
const options = { operationalFiltered: false, formatDisplayDate: (value: string | Date) => String(value) };

async function reopenedWorkbook() {
  const spec = download.mock.calls[0][0] as UniversalExcelWorkbookSpec;
  const { workbook } = buildUniversalExcelWorkbook(spec);
  const result = new ExcelJS.Workbook();
  await result.xlsx.load(await workbook.xlsx.writeBuffer());
  return result.worksheets[0];
}

describe("ERP Daybook Excel native amounts", () => {
  beforeEach(() => download.mockReset().mockResolvedValue([]));

  it("writes historical USD summary amounts as numbers, not currency-formatted strings", async () => {
    await exportDaybookSummary([voucher], options);
    const ws = await reopenedWorkbook();
    expect(ws.getCell("A6").value).toBe("001278");
    expect(ws.getCell("E6").value).toBe(1250.25);
    expect(ws.getCell("E6").numFmt).toContain('"$"');
  });

  it("exports selected local summary amounts as numeric values with matching currency", async () => {
    await exportDaybookSummary([voucher], {
      ...options,
      projection: { currencyCode: "ZMW", amount: (value) => Number(value) * 20 },
    });
    const ws = await reopenedWorkbook();
    expect(ws.getCell("E6").value).toBe(25005);
    expect(ws.getCell("E6").numFmt).toContain("K");
  });

  it("preserves native currency, historical USD and rate as separate numeric cells", async () => {
    const detailed = {
      ...voucher,
      entries: [
        {
          accountName: "Supplier",
          transactionCurrency: "EUR",
          transactionDebitAmount: "920.123456",
          transactionCreditAmount: "0",
          baseDebitAmount: "1000.123456",
          baseCreditAmount: "0",
          historicalExchangeRate: "0.9201234567",
        },
      ],
    };
    await exportDaybookDetail([detailed], options);
    const ws = await reopenedWorkbook();
    expect(ws.getCell("G6").value).toBe(920.123456);
    expect(ws.getCell("G6").numFmt).toContain('"€"');
    expect(ws.getCell("H6").value).toBe(0);
    expect(ws.getCell("I6").value).toBe(1000.123456);
    expect(ws.getCell("I6").numFmt).toContain('"$"');
    expect(ws.getCell("K6").value).toBe(0.9201234567);
    expect(ws.getCell("K6").numFmt).not.toContain("$");
  });
});
