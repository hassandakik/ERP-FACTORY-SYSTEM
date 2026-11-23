// Extracted from ./excelImport.ts
import type ExcelJS from "exceljs";

export type ArgbColor = { argb?: string };

type ExcelConditionalStyle = {
  fill?: { fgColor?: ArgbColor };
  font?: { color?: ArgbColor; bold?: boolean; italic?: boolean };
};

type ExcelConditionalRule = {
  type?: string;
  priority?: number;
  operator?: string;
  formulae?: readonly (string | number)[];
  style?: ExcelConditionalStyle;
  cfvo?: readonly object[];
  color?: ArgbColor | readonly ArgbColor[];
  top?: boolean;
  percent?: boolean;
  rank?: number;
};

type ExcelConditionalFormatting = { ref?: string; rules?: ExcelConditionalRule[] };

type WorksheetWithConditionalFormatting = ExcelJS.Worksheet & {
  conditionalFormattings?: ExcelConditionalFormatting[];
};

type FortuneConditionalStyle = { bg?: string; fc?: string; bl?: 1; it?: 1 };

export type FortuneCondition = {
  ref?: string;
  type?: string;
  priority: number;
  operator?: string;
  formulae?: readonly (string | number)[];
  format?: FortuneConditionalStyle;
  cfvo?: readonly object[];
  color?: string | string[];
  top?: boolean;
  percent?: boolean;
  rank?: number;
};

export type AutoFilterSelection = { row: [number, number]; column: [number, number] };

export type ExcelAutoFilter =
  | string
  | {
      from?: { row?: number; col?: number };
      to?: { row?: number; col?: number };
      ref?: string;
    };

type FortuneCellFormat = { fa: string; t: string };

export type FortuneBorderSegment = { style: number; color: string };

export type FortuneCellValue = {
  f?: string;
  v?: ExcelJS.CellValue | null;
  m?: string;
  ct?: FortuneCellFormat;
  bl?: 1;
  it?: 1;
  un?: 1;
  cl?: 1;
  fs?: number;
  fc?: string;
  ff?: string;
  bg?: string;
  ht?: number;
  vt?: number;
  tb?: number;
  b?: Record<string, FortuneBorderSegment>;
};

export function argbToHex(argb?: string): string | undefined {
  if (!argb || argb.length < 6) return undefined;
  // ExcelJS ARGB: 'FF0000FF' (AA RR GG BB) → '#0000FF'
  const hex = argb.length >= 8 ? argb.slice(2) : argb;
  return `#${hex.toUpperCase()}`;
}

function cfStyleToFortune(style?: ExcelConditionalStyle): FortuneConditionalStyle {
  if (!style) return {};
  const result: FortuneConditionalStyle = {};
  if (style.fill?.fgColor?.argb) result.bg = argbToHex(style.fill.fgColor.argb);
  if (style.font?.color?.argb) result.fc = argbToHex(style.font.color.argb);
  if (style.font?.bold) result.bl = 1;
  if (style.font?.italic) result.it = 1;
  return result;
}

export function buildConditions(ws: ExcelJS.Worksheet): FortuneCondition[] {
  const conditions: FortuneCondition[] = [];
  try {
    const cfs = (ws as WorksheetWithConditionalFormatting).conditionalFormattings ?? [];
    for (const cf of cfs) {
      for (const rule of cf.rules ?? []) {
        try {
          const base = {
            ref: cf.ref,
            type: rule.type,
            priority: rule.priority ?? 1,
          };
          if (rule.type === "cellIs") {
            conditions.push({
              ...base,
              operator: rule.operator,
              formulae: rule.formulae,
              format: cfStyleToFortune(rule.style),
            });
          } else if (rule.type === "colorScale") {
            const colors = Array.isArray(rule.color) ? rule.color : [];
            conditions.push({
              ...base,
              cfvo: rule.cfvo,
              color: colors.map((color) => argbToHex(color?.argb) ?? "#ffffff"),
            });
          } else if (rule.type === "dataBar") {
            const color = !Array.isArray(rule.color) ? (rule.color as ArgbColor | undefined) : undefined;
            conditions.push({
              ...base,
              cfvo: rule.cfvo,
              color: argbToHex(color?.argb),
            });
          } else if (rule.type === "formula") {
            conditions.push({
              ...base,
              formulae: rule.formulae,
              format: cfStyleToFortune(rule.style),
            });
          } else if (rule.type === "top10") {
            conditions.push({
              ...base,
              top: rule.top,
              percent: rule.percent,
              rank: rule.rank,
              format: cfStyleToFortune(rule.style),
            });
          }
          // Skip unknown types silently
        } catch {
          // skip malformed rule
        }
      }
    }
  } catch {
    // never fail import because of condFmt parse error
  }
  return conditions;
}

export function decodeAutoFilter(af: ExcelAutoFilter): AutoFilterSelection | null {
  try {
    let refStr: string | undefined;
    if (typeof af === "string") {
      refStr = af;
    } else if (af && typeof af === "object") {
      // {from: {row, col}, to: {row, col}}  (ExcelJS internal after reload)
      if (af.from && af.to) {
        const c1 = af.from.col !== undefined ? af.from.col - 1 : 0;
        const r1 = af.from.row !== undefined ? af.from.row - 1 : 0;
        const c2 = af.to.col !== undefined ? af.to.col - 1 : 0;
        const r2 = af.to.row !== undefined ? af.to.row - 1 : 0;
        return { row: [r1, r2], column: [c1, c2] };
      }
      // might have a ref string
      if (af.ref) refStr = af.ref;
    }
    if (!refStr) return null;
    const m = refStr.match(/\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)/i);
    if (!m) return null;
    const colLetterToIdx = (s: string) => {
      let n = 0;
      for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
      return n - 1;
    };
    return {
      row: [parseInt(m[2]) - 1, parseInt(m[4]) - 1],
      column: [colLetterToIdx(m[1]), colLetterToIdx(m[3])],
    };
  } catch {
    return null;
  }
}
