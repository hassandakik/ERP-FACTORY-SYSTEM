import type { WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import { WORKSHEET_LAYOUT_LIMITS as L } from "@shared/reportBuilder/worksheetLayout";
import { readBoundedWorkbookZip } from "../automation-grant/importZip";
import { child, children, parseXml, NS, REL, PKG, type XmlNode } from "../automation-grant/importXml";
import { inspectPackage } from "../automation-grant/importPackage";
import { failParity as fail, verifyGeneratedSheet } from "./generatedSheetScan";

type WorkbookEntries = ReturnType<typeof readBoundedWorkbookZip>;
const THEME = "xl/theme/theme1.xml";

function verifyPackageEntries(entries: WorkbookEntries, plan: WorksheetPlan) {
  const allowed = new Set([
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/styles.xml",
    THEME,
    ...plan.sheets.map((_, i) => "xl/worksheets/sheet" + (i + 1) + ".xml"),
  ]);
  if ([...entries.keys()].some((k) => !allowed.has(k))) fail();
}

function cellStyleCount(styles: XmlNode) {
  const xfs = child(styles, "cellXfs");
  const styleCount = xfs ? children(xfs, "xf").length : 0;
  if (!styleCount || styleCount > 4096) fail();
  return styleCount;
}

/** Workbook and stylesheet roots: no defined names, external references or 1904 dates; returns the style count. */
function verifyWorkbookParts(workbook: XmlNode, styles: XmlNode) {
  if (
    workbook.name !== "workbook" ||
    workbook.uri !== NS ||
    styles.name !== "styleSheet" ||
    styles.uri !== NS ||
    child(workbook, "definedNames") ||
    child(workbook, "externalReferences") ||
    ["1", "true"].includes(child(workbook, "workbookPr")?.attrs.date1904 ?? "")
  )
    fail();
  return cellStyleCount(styles);
}

function verifyWorkbookRelationships(
  relationships: XmlNode,
  rels: XmlNode[],
  entries: WorkbookEntries,
  plan: WorksheetPlan
) {
  if (
    relationships.name !== "Relationships" ||
    relationships.uri !== PKG ||
    rels.length !== plan.sheets.length + 1 + (entries.has(THEME) ? 1 : 0) ||
    new Set(rels.map((r) => r.attrs.Id)).size !== rels.length ||
    rels.some((r) => r.attrs.TargetMode === "External")
  )
    fail();
}

function verifyRootRelationship(entries: WorkbookEntries) {
  const root = parseXml(entries.get("_rels/.rels"));
  const rootRels = children(root, "Relationship", PKG);
  if (
    rootRels.length !== 1 ||
    rootRels[0].attrs.Type !== REL + "/officeDocument" ||
    rootRels[0].attrs.Target !== "xl/workbook.xml" ||
    rootRels[0].attrs.TargetMode === "External"
  )
    fail();
}

function verifyStyleAndThemeRelationships(rels: XmlNode[], entries: WorkbookEntries) {
  for (const [type, target] of [
    ["styles", "styles.xml"],
    ...(entries.has(THEME) ? [["theme", "theme/theme1.xml"]] : []),
  ]) {
    if (rels.filter((r) => r.attrs.Type === REL + "/" + type && r.attrs.Target === target).length !== 1) fail();
  }
}

function verifyWorksheetEntry(sheet: XmlNode, rels: XmlNode[], name: string, path: string) {
  const rel = rels.find((r) => r.attrs.Id === sheet.attrs["r:id"]);
  if (
    sheet.attrs.name !== name ||
    (sheet.attrs.state ?? "visible") !== "visible" ||
    rel?.attrs.Type !== REL + "/worksheet" ||
    rel.attrs.Target !== path
  )
    fail();
}

/** Independently decode all cells, not just the preview viewport. Compare
 * visible workbook identity, stored values and merge geometry to the plan.
 * No arbitrary formulas, external relationships or extra worksheet parts. */
export function verifyGeneratedWorkbook(bytes: Buffer, plan: WorksheetPlan): number {
  const entries = readBoundedWorkbookZip(bytes);
  verifyPackageEntries(entries, plan);
  inspectPackage(entries);
  const workbook = parseXml(entries.get("xl/workbook.xml")),
    styles = parseXml(entries.get("xl/styles.xml"));
  const styleCount = verifyWorkbookParts(workbook, styles);
  const sheets = children(child(workbook, "sheets") ?? workbook, "sheet");
  if (sheets.length !== plan.sheets.length) return fail();
  const relationships = parseXml(entries.get("xl/_rels/workbook.xml.rels"));
  const rels = children(relationships, "Relationship", PKG);
  verifyWorkbookRelationships(relationships, rels, entries, plan);
  verifyRootRelationship(entries);
  verifyStyleAndThemeRelationships(rels, entries);
  let checked = 0;
  for (const [i, sheet] of sheets.entries()) {
    const planSheet = plan.sheets[i],
      path = "worksheets/sheet" + (i + 1) + ".xml";
    verifyWorksheetEntry(sheet, rels, planSheet.name, path);
    checked += verifyGeneratedSheet(entries.get("xl/" + path), planSheet, styleCount);
    if (checked > L.occupiedCells) return fail();
  }
  return checked;
}
