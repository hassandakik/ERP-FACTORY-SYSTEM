/**
 * The supplier usage report's PDF and Excel writers.
 *
 * These two functions decide, among other things, whether cost per kilo and cost
 * per bale appear in a report a user is about to download. That decision is a
 * boolean passed in by the route from the caller's permissions, and it had no
 * test: a change to the column layout that dropped the branch would leak
 * supplier costs to the roles the route deliberately hides them from.
 *
 * Both writers stream into the response, so the response here is a real
 * collector and the produced workbook is opened again and read back.
 */
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  generateEmptyExcel,
  generateEmptyPdf,
  generateExcel,
  generatePdf,
  type MixSourceRow,
  type ReportDownloadResponse,
  type SupplierUsageBaleRow,
  type SupplierUsageSummaryRow,
} from "../server/routes/factory-reports/_helpers";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { defined } from "@shared/defined";
import { DEFAULT_DOCUMENT_IDENTITY } from "../server/services/companyDocumentIdentity";

const testCompany = { ...DEFAULT_DOCUMENT_IDENTITY, heading: "Test Company" };

/** A response that keeps what was written to it instead of sending it anywhere. */
class CollectingResponse extends Writable implements ReportDownloadResponse {
  readonly headers = new Map<string, unknown>();
  private readonly chunks: Buffer[] = [];
  readonly done = new Promise<void>((resolve) => {
    this.once("finish", () => resolve());
  });

  body(): Buffer {
    return Buffer.concat(this.chunks);
  }

  setHeader(name: string, value: number | string | readonly string[]): this {
    this.headers.set(name, value);
    return this;
  }

  override _write(chunk: Buffer | string, _encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
    this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    callback();
  }
}

function collectingResponse(): CollectingResponse {
  return new CollectingResponse();
}

const supplierSummaries = [
  {
    supplierName: "Northern Mills",
    openingBalance: 120.5,
    totalPurchasedKg: 400,
    totalUsedKg: 300,
    remaining: 220.5,
    avgCostPerKg: 1.2345,
    costPerBale: 45.67,
    totalBales: 8,
  },
  // The writers read only the columns above; the id, total cost and bale list are left out.
] as SupplierUsageSummaryRow[];

const baleBreakdown = [
  {
    baleId: 91,
    baleCode: "BALE-091",
    materials: [
      { containerNumber: "MSKU1234567", weightKg: 60 },
      { containerNumber: "TGHU7654321", weightKg: 40 },
    ],
    weightKg: 100,
    date: "2026-02-10",
  },
] as SupplierUsageBaleRow[];

async function excelFrom(res: CollectingResponse): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(res.body()));
  return workbook;
}

function sheetText(sheet: ExcelJS.Worksheet): string {
  const parts: string[] = [];
  sheet.eachRow((row) => row.eachCell({ includeEmpty: false }, (cell) => parts.push(String(cell.value))));
  return parts.join("|");
}

describe("supplier usage report — empty period", () => {
  it("sends a PDF that says so rather than an empty file", async () => {
    const res = collectingResponse();
    generateEmptyPdf(res, "Test Company", "2026-01-01", "2026-01-31");
    await res.done;

    expect(String(res.headers.get("Content-Type"))).toBe("application/pdf");
    expect(String(res.headers.get("Content-Disposition"))).toContain("2026-01-01");
    expect(res.body().subarray(0, 4).toString()).toBe("%PDF");
  });

  it("sends a workbook with a no-data notice", async () => {
    const res = collectingResponse();
    await generateEmptyExcel(res, testCompany, "2026-01-01", "2026-01-31");

    const workbook = await excelFrom(res);
    const summary = defined(workbook.getWorksheet("Summary"), "Summary worksheet");
    expect(sheetText(summary)).toContain("No data found");
    expect(sheetText(summary)).toContain("Test Company");
    expect(Number(res.headers.get("Content-Length"))).toBe(res.body().byteLength);
  });
});

describe("supplier usage report — PDF", () => {
  it("streams a PDF that carries the period in its filename", async () => {
    const res = collectingResponse();
    await generatePdf(res, "Test Company", "2026-02-01", "2026-02-28", supplierSummaries, baleBreakdown, false);
    await res.done;

    expect(String(res.headers.get("Content-Disposition"))).toContain("supplier_usage_report_2026-02-01_2026-02-28");
    expect(res.body().subarray(0, 4).toString()).toBe("%PDF");
    expect(res.body().byteLength).toBeGreaterThan(1000);
  });

  it("still produces a document when there is nothing to break down", async () => {
    const res = collectingResponse();
    await generatePdf(res, "Test Company", "2026-02-01", "2026-02-28", supplierSummaries, [], true);
    await res.done;

    expect(res.body().subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("supplier usage report — Excel", () => {
  type ContainerInfo = { containerNumber: string; supplierId: number | null };
  // The container carries no supplier link, so its rows read "Unknown".
  const containerMap = new Map<number, ContainerInfo>([[1, { containerNumber: "MSKU1234567" } as ContainerInfo]]);
  const supplierMap = new Map<number, { name: string }>([[1, { name: "Northern Mills" }]]);
  const allMixSources = [
    // The mix-source sheet reads the container and weight; weights arrive as numeric strings.
    { containerId: 1, weightKg: "60" },
    { containerId: 1, weightKg: "40" },
  ] as MixSourceRow[];

  it("includes the cost columns when costs are shown", async () => {
    const res = collectingResponse();
    await generateExcel(
      res,
      testCompany,
      "2026-02-01",
      "2026-02-28",
      supplierSummaries,
      baleBreakdown,
      allMixSources,
      containerMap,
      supplierMap,
      false
    );

    const text = sheetText(
      defined((await excelFrom(res)).getWorksheet("Summary"), "(await excelFrom(res)).getWorksheet('Summary')")
    );
    expect(text).toContain("Northern Mills");
    expect(text.toLowerCase()).toContain("cost");
  });

  it("omits every cost column when costs are hidden", async () => {
    const res = collectingResponse();
    await generateExcel(
      res,
      testCompany,
      "2026-02-01",
      "2026-02-28",
      supplierSummaries,
      baleBreakdown,
      allMixSources,
      containerMap,
      supplierMap,
      true
    );

    const workbook = await excelFrom(res);
    const everySheet = workbook.worksheets.map((sheet) => sheetText(sheet)).join("|");

    // The caller hides costs because of who is asking. A cost that survives in
    // any sheet of the workbook is the same leak whether it is on the first
    // sheet or the last.
    expect(everySheet).toContain("Northern Mills");
    expect(everySheet.toLowerCase()).not.toContain("cost");
    expect(everySheet).not.toContain("1.2345");
    expect(everySheet).not.toContain("45.67");
  });

  it("names the workbook after the requested period", async () => {
    const res = collectingResponse();
    await generateExcel(
      res,
      testCompany,
      "2026-03-01",
      "2026-03-31",
      supplierSummaries,
      [],
      [],
      new Map(),
      new Map(),
      false
    );

    expect(String(res.headers.get("Content-Disposition"))).toContain("2026-03-01_2026-03-31");
    expect(Number(res.headers.get("Content-Length"))).toBe(res.body().byteLength);
  });
});
