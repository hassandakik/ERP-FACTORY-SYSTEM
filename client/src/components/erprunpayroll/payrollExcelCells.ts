/** Styled cells of the payroll run workbook. */
const thinBlack = { style: "thin", color: { rgb: "000000" } };
const allBorders = { top: thinBlack, bottom: thinBlack, left: thinBlack, right: thinBlack };

export const hCell = (v: string) => ({
  v,
  t: "s",
  s: {
    fill: { patternType: "solid", fgColor: { rgb: "111111" } },
    font: { bold: true, color: { rgb: "FFFFFF" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: allBorders,
  },
});
export const dCell = (v: string, isAlt: boolean, opts?: { bold?: boolean; right?: boolean; color?: string }) => ({
  v,
  t: "s",
  s: {
    fill: { patternType: "solid", fgColor: { rgb: isAlt ? "F5F5F5" : "FFFFFF" } },
    font: { bold: opts?.bold ?? false, color: { rgb: opts?.color ?? "000000" } },
    alignment: { horizontal: opts?.right ? "right" : "left", vertical: "center" },
    border: allBorders,
  },
});
export const totCell = (v: string, bg: string) => ({
  v,
  t: "s",
  s: {
    fill: { patternType: "solid", fgColor: { rgb: bg } },
    font: { bold: true, color: { rgb: "FFFFFF" } },
    alignment: { horizontal: "right", vertical: "center" },
    border: allBorders,
  },
});
