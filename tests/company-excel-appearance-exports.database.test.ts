import { createServer } from "node:http";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import {
  excelAppearanceSettingKey,
  loadCompanyExcelAppearance,
  saveCompanyExcelAppearance,
} from "../server/services/excelAppearanceSettings";
import { db } from "../server/db";
import { documentHeading } from "@shared/universal-excel/appearanceSettings";
import { loadCompanyDocumentIdentity } from "../server/services/companyDocumentIdentity";
import { buildUniversalExcelAttachment, sendUniversalExcelWorkbook } from "../server/services/universalExcelExport";
import { companies } from "../shared/schema";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "../shared/universal-excel/appearanceSettings";
import type { UniversalExcelWorkbookSpec } from "../shared/universal-excel/engine";
import { withReportWorld } from "./helpers/reportCaseWorld";

const spec = (over: Partial<UniversalExcelWorkbookSpec> = {}): UniversalExcelWorkbookSpec => ({
  schemaVersion: 1,
  mode: "report",
  title: "Stock",
  sheets: [
    {
      name: "Stock",
      kind: "table",
      columns: [
        { key: "code", header: "Code", type: "text" },
        { key: "day", header: "Day", type: "date" },
      ],
      rows: [{ code: "0001", day: "2026-01-10" }],
    },
  ],
  ...over,
});

/** The same report downloaded over HTTP. */
async function downloaded(change: Partial<UniversalExcelWorkbookSpec>, companyId?: number) {
  const server = createServer((_req, res) => {
    void sendUniversalExcelWorkbook(res, "Stock.xlsx", spec(change), companyId);
  });
  const response = await request(server)
    .get("/")
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    });
  expect(response.headers["content-disposition"]).toBe(
    "attachment; filename=\"Stock.xlsx\"; filename*=UTF-8''Stock.xlsx"
  );
  return readBack(response.body);
}

/** The brand and the date format of an exported workbook. */
async function exported(change: Partial<UniversalExcelWorkbookSpec>, companyId?: number) {
  const { buffer, results } = await buildUniversalExcelAttachment(spec(change), companyId);
  expect(results).toHaveLength(1);
  return readBack(buffer);
}

async function readBack(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(buffer));
  const formats = new Set<string>();
  const text: string[] = [];
  workbook.worksheets[0].eachRow((row) =>
    row.eachCell((cell) => {
      text.push(cell.text);
      if (cell.numFmt && cell.value instanceof Date) formats.add(cell.numFmt);
    })
  );
  return { branded: text.some((value) => value.includes("Green Yard")), formats: [...formats] };
}

async function companyName(companyId: number): Promise<string> {
  const [row] = await db.select({ name: companies.name }).from(companies).where(eq(companies.id, companyId));
  return row.name;
}

describe("a company's own Excel report appearance", () => {
  it("is used in that company's reports unless the report brings its own", async () => {
    await withReportWorld(async (w) => {
      expect(await loadCompanyExcelAppearance(w.companyId)).toEqual(DEFAULT_EXCEL_APPEARANCE_SETTINGS);
      const mine = {
        ...DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        brandName: "Green Yard",
        showBranding: true,
        dateFormat: "mm/dd/yyyy" as const,
      };
      await saveCompanyExcelAppearance(w.companyId, { ...mine, brandName: "Old Yard" });
      await saveCompanyExcelAppearance(w.companyId, mine);
      expect(await loadCompanyExcelAppearance(w.companyId)).toEqual(mine);
      expect(await exported({}, w.companyId)).toEqual({ branded: true, formats: ["mm/dd/yyyy"] });
      expect(await exported({ dateFormat: "dd/mm/yyyy" }, w.companyId)).toEqual({
        branded: true,
        formats: ["dd/mm/yyyy"],
      });
      expect((await exported({})).branded).toBe(false);
      expect((await exported({ appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS }, w.companyId)).branded).toBe(false);
      expect((await exported({}, await w.otherCompany())).branded).toBe(false);
      expect(await downloaded({}, w.companyId)).toEqual({ branded: true, formats: ["mm/dd/yyyy"] });
      expect(await downloaded({ dateFormat: "dd/mm/yyyy" }, w.companyId)).toEqual({
        branded: true,
        formats: ["dd/mm/yyyy"],
      });
      expect((await downloaded({})).branded).toBe(false);
      await expect(saveCompanyExcelAppearance(w.companyId, { ...mine, accentColor: "red" })).rejects.toThrow();
      expect(await loadCompanyExcelAppearance(w.companyId)).toEqual(mine);
    });
  });

  it("heads documents with the saved brand, else the company's own name", async () => {
    await withReportWorld(async (w) => {
      const own = await loadCompanyDocumentIdentity(w.companyId);
      expect(own.appearance).toEqual(DEFAULT_EXCEL_APPEARANCE_SETTINGS);
      expect(own.heading).toBe(await companyName(w.companyId));

      const saved = { ...DEFAULT_EXCEL_APPEARANCE_SETTINGS, brandName: "Green Yard", accentColor: "#0A7D3C" };
      await saveCompanyExcelAppearance(w.companyId, saved);
      expect(await loadCompanyDocumentIdentity(w.companyId)).toEqual({ heading: "Green Yard", appearance: saved });

      const other = await w.otherCompany();
      expect((await loadCompanyDocumentIdentity(other)).heading).toBe(await companyName(other));
    });
  });

  it("uses the system name when a company has none", () => {
    expect(documentHeading("  ")).toBe("DAKZO SYSTEMS");
    expect(documentHeading(null)).toBe("DAKZO SYSTEMS");
  });

  it.each([0, -1, 1.5])("refuses company %s", (companyId) => {
    expect(() => excelAppearanceSettingKey(companyId)).toThrow("Invalid Excel settings company");
  });
});
