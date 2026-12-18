import type { Worksheet } from "exceljs";
import type { SheetConfig } from "@fortune-sheet/core";
import type { Sheet as FortuneSheet } from "@fortune-sheet/core";
import { asRecord } from "@shared/typeGuards";
import { applyFortuneStyleToCell, type SyncedFortuneCell } from "./excelSyncHelpers";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ExcelSpreadsheetData = {
  mode: "excel";
  rawXlsx: string; // base64-encoded original .xlsx binary
  sheets: FortuneSheet[];
};

export type SpreadsheetData = ExcelSpreadsheetData | FortuneSheet[];

/**
 * A saved spreadsheet is opaque JSON from a `jsonb` column, so it arrives as
 * `unknown` and this guard is what makes it usable — the narrowing is the point
 * of the function, and it must not start from a type it never verified.
 */
export function isExcelMode(data: unknown): data is ExcelSpreadsheetData {
  const record = asRecord(data);
  return record?.mode === "excel" && typeof record.rawXlsx === "string";
}

// ─── Base64 helpers ──────────────────────────────────────────────────────────

export function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  // Process byte-by-byte to stay compatible with all TS/ES targets
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// ─── Style maps ───────────────────────────────────────────────────────────────

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Iterates Fortune Sheet cells regardless of sparse (celldata) or dense (data) format */
function iterateFortuneCells(sheet: FortuneSheet, cb: (r: number, c: number, v: SyncedFortuneCell) => void): void {
  const s = sheet;
  if (Array.isArray(s.celldata)) {
    for (const { r, c, v } of s.celldata) {
      if (v !== null && v !== undefined) cb(r, c, v);
    }
    return;
  }
  if (!Array.isArray(s.data)) return;
  const visitDataCells = (cells: NonNullable<typeof s.data>) => {
    for (let r = 0; r < cells.length; r++) {
      const row = cells[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < row.length; c++) {
        const v = row[c];
        if (v !== null && v !== undefined) cb(r, c, v);
      }
    }
  };
  visitDataCells(s.data);
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Applies Fortune Sheet edits back into the original xlsx workbook.
 * Advanced features (tables, conditional formatting, data validation,
 * named ranges) are preserved automatically because ExcelJS reads and
 * re-writes them without modification.
 */
export async function syncFortuneToXlsx(rawXlsx: string, sheets: FortuneSheet[]): Promise<ArrayBuffer> {
  const excelJsModule = await import("exceljs");
  const ExcelJSRuntime = excelJsModule.default ?? excelJsModule;
  const wb = new ExcelJSRuntime.Workbook();
  await wb.xlsx.load(base64ToArrayBuffer(rawXlsx));

  for (let sheetIdx = 0; sheetIdx < sheets.length; sheetIdx++) {
    const fsSheet = sheets[sheetIdx];

    // Match by name first, fall back to index
    let ws = wb.getWorksheet(fsSheet.name);
    if (!ws) ws = wb.getWorksheet(sheetIdx + 1);
    if (!ws) continue;

    // Build a map of Fortune Sheet cells: "r_c" → cell value object
    const cellMap = new Map();
    let maxFsR = 0;
    let maxFsC = 0;

    iterateFortuneCells(fsSheet, (r, c, v) => {
      cellMap.set(`${r}_${c}`, v);
      if (r > maxFsR) maxFsR = r;
      if (c > maxFsC) maxFsC = c;
    });
    // Determine bounding range from ExcelJS dimensions
    let maxExcelR = 0;
    let maxExcelC = 0;
    const resolveTryExcelJsTypes = () => {
      try {
      // ExcelJS types `dimensions` as a Range, whose bottom/right are the
      // 1-based last used row and column.
      const dim = ws.dimensions;
      if (dim) {
        maxExcelR = Math.max(0, (dim.bottom ?? 0) - 1);
        maxExcelC = Math.max(0, (dim.right ?? 0) - 1);
      }
    } catch {
      // ignore
    }
    };
    resolveTryExcelJsTypes();

    const boundR = Math.max(maxFsR, maxExcelR);
    const boundC = Math.max(maxFsC, maxExcelC);
    // Apply cell values and styles over the full bounding range
    const resolveBoundKeyExcelCell = () => {
      for (let r = 0; r <= boundR; r++) {
      for (let c = 0; c <= boundC; c++) {
        const key = `${r}_${c}`;
        const excelCell = ws.getCell(r + 1, c + 1);
        const v = cellMap.get(key);
        if (v !== undefined) {
          applyFortuneStyleToCell(excelCell, v);
        } else {
          // Cell was cleared in Fortune Sheet — clear the Excel cell value
          // but do NOT clear style (preserves table header styling, etc.)
          excelCell.value = null;
        }
      }
    }
    };
    resolveBoundKeyExcelCell();

    // ── Merged cells: unmerge all, then re-apply Fortune Sheet merges ─────
    // Collect existing merge addresses before modifying
    const existingMergeAddrs = Object.keys(ws._merges || {});
    for (const addr of existingMergeAddrs) {
      try {
        ws.unMergeCells(addr);
      } catch {
        // ignore invalid merge
      }
    }
    const cfg = fsSheet.config || {};
    applyWorksheetLayout(cfg, ws);
    // ── Column widths / hidden ────────────────────────────────────────────
    const applyCfgColumnlen = () => {
      if (cfg.columnlen) {
        for (const [ci, wpx] of Object.entries(cfg.columnlen)) {
          const col = ws.getColumn(Number(ci) + 1);
          col.width = Math.round((Number(wpx) / 7) * 100) / 100;
        }
      }
    };
    applyCfgColumnlen();
    const applyCfgColhidden = () => {
      if (cfg.colhidden) {
        for (const ci of Object.keys(cfg.colhidden)) {
          ws.getColumn(Number(ci) + 1).hidden = true;
        }
      }
    };
    applyCfgColhidden();

    // ── Advanced features are NOT touched ────────────────────────────────
    // ExcelJS preserves tables, conditionalFormattings, dataValidations,
    // autoFilter, and wb.definedNames automatically from the loaded binary.
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

function applyWorksheetLayout(cfg: SheetConfig, ws: Worksheet) {
  if (cfg.merge) {
    for (const m of Object.values(cfg.merge)) {
      try {
        ws.mergeCells(m.r + 1, m.c + 1, m.r + m.rs, m.c + m.cs);
      } catch {
        // ignore merge errors
      }
    }
  }

  // ── Row heights / hidden ──────────────────────────────────────────────
  if (cfg.rowlen) {
    for (const [ri, hpx] of Object.entries(cfg.rowlen)) {
      const row = ws.getRow(Number(ri) + 1);
      row.height = Math.round(Number(hpx) / 1.333);
    }
  }
  if (cfg.rowhidden) {
    for (const ri of Object.keys(cfg.rowhidden)) {
      ws.getRow(Number(ri) + 1).hidden = true;
    }
  }
}
