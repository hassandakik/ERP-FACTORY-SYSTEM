// Extracted from ./excelSync.ts
import { XL } from "@shared/reportColors";
import type ExcelJS from "exceljs";
import type { Cell as FortuneCell } from "@fortune-sheet/core";

/** One side of a Fortune Sheet cell border, as the editor serializes it. */
interface FortuneCellBorder {
  style?: number | string;
  color?: string;
}

/**
 * A Fortune Sheet cell as this converter consumes it.
 *
 * `@fortune-sheet/core`'s exported `Cell` is incomplete for round-tripping: it
 * has no per-side border record (`b`), which the editor does write, and it
 * types the text-wrap flag `tb` as a string although saved sheets carry it as a
 * number. Extending the library type here names exactly what the declaration is
 * missing while leaving every other field checked against the library.
 */
export type SyncedFortuneCell = Omit<FortuneCell, "tb"> & {
  b?: Partial<Record<FortuneBorderSide, FortuneCellBorder>>;
  tb?: string | number;
};

type FortuneBorderSide = "l" | "r" | "t" | "b";

// Fortune Sheet border style number → ExcelJS style string
const FS_TO_XL_BORDER: Record<number, string> = {
  1: "thin",
  2: "hair",
  3: "dotted",
  4: "dashed",
  5: "dashDot",
  6: "dashDotDot",
  7: "double",
  8: "medium",
  9: "mediumDashed",
  10: "mediumDashDot",
  11: "mediumDashDotDot",
  12: "slantDashDot",
  13: "thick",
};

// Fortune Sheet ht → ExcelJS horizontal alignment
const FS_TO_XL_H: Record<number, ExcelJS.Alignment["horizontal"]> = {
  0: "center",
  1: "left",
  2: "right",
};

// Fortune Sheet vt → ExcelJS vertical alignment
const FS_TO_XL_V: Record<number, ExcelJS.Alignment["vertical"]> = {
  0: "middle",
  1: "top",
  2: "bottom",
};

/** Converts #RRGGBB to ExcelJS ARGB (FFRRGGBB) */
function hexToArgb(hex?: string): string {
  if (!hex) return XL.ink;
  return "FF" + hex.replace("#", "").toUpperCase().padStart(6, "0");
}

/** Maps Fortune Sheet cell value object into an ExcelJS cell */
export function applyFortuneStyleToCell(excelCell: ExcelJS.Cell, v: SyncedFortuneCell | null): void {
  if (!v) {
    excelCell.value = null;
    return;
  }

  // Value / formula
  assignExcelValue(v, excelCell);

  // Font
  if (v.bl || v.it || v.un || v.cl || v.fs || v.fc || v.ff) {
    const font = buildCellFont(v);
    excelCell.font = font as ExcelJS.Font;
  }

  // Fill
  if (v.bg) {
    excelCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: hexToArgb(v.bg) },
    } as ExcelJS.Fill;
  }

  // Alignment
  applyCellFormatting(v, excelCell);

  // Borders
  if (v.b) {
    const border: Partial<ExcelJS.Borders> = {};
    const sides: [FortuneBorderSide, keyof ExcelJS.Borders][] = [
      ["l", "left"],
      ["r", "right"],
      ["t", "top"],
      ["b", "bottom"],
    ];
    for (const [fsKey, xlKey] of sides) {
      const bd = v.b[fsKey];
      if (bd?.style) {
        const style = FS_TO_XL_BORDER[Number(bd.style)];
        if (style) {
          (border as { [key: string]: unknown })[xlKey] = {
            style,
            color: { argb: hexToArgb(bd.color) },
          };
        }
      }
    }
    if (Object.keys(border).length > 0) excelCell.border = border as ExcelJS.Borders;
  }

  // Number format
  const fa = v.ct?.fa;
  if (fa && fa !== "General" && fa !== "@") {
    excelCell.numFmt = fa;
  }
}

function applyCellFormatting(v: SyncedFortuneCell, excelCell: ExcelJS.Cell) {
  const ht = v.ht !== undefined ? FS_TO_XL_H[Number(v.ht)] : undefined;
  const vt = v.vt !== undefined ? FS_TO_XL_V[Number(v.vt)] : undefined;
  const wrap = v.tb === 2 || v.tb === "2";
  if (ht || vt || wrap) {
    const alignment: Partial<ExcelJS.Alignment> = {};
    if (ht) alignment.horizontal = ht;
    if (vt) alignment.vertical = vt;
    if (wrap) alignment.wrapText = true;
    excelCell.alignment = alignment as ExcelJS.Alignment;
  }
}

function buildCellFont(v: SyncedFortuneCell) {
  const font: Partial<ExcelJS.Font> = {};
  if (v.bl) font.bold = true;
  if (v.it) font.italic = true;
  if (v.un) font.underline = true;
  if (v.cl) font.strike = true;
  if (v.fs) font.size = Number(v.fs);
  if (v.fc) font.color = { argb: hexToArgb(v.fc) };
  if (v.ff) font.name = String(v.ff);
  return font;
}

function assignExcelValue(v: SyncedFortuneCell, excelCell: ExcelJS.Cell) {
  if (v.f) {
    excelCell.value = { formula: v.f, result: v.v ?? undefined } as ExcelJS.CellValue;
  } else if (v.v !== undefined && v.v !== null) {
    excelCell.value = v.v;
  } else if (v.m !== undefined && v.m !== "") {
    excelCell.value = v.m;
  } else {
    excelCell.value = null;
  }
}
